import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma, type PrismaTransactionClient } from "@/lib/db";
import { canWriteEquipment } from "@/lib/equipment/access";
import { FIELD_ERROR_CODES, validateCountedQty } from "@/lib/equipment/inventory-field";
import {
  fieldAssignRoom,
  fieldCount,
  fieldDocumentVerify,
  fieldManualFound,
  fieldRoomClose,
  fieldRoomOpen,
  fieldScan,
  lockFieldInventory,
  type FieldActionResult,
  type FieldInventory,
} from "@/lib/equipment/inventory-field-actions";
import { resolveScanCode } from "@/lib/equipment/scan-resolve";

const ACTIONS = ["room_open", "scan", "room_close", "count", "manual_found", "document_verify", "assign_room"] as const;
type Action = (typeof ACTIONS)[number];

const MAX_CODE_LENGTH = 500;
const MAX_LINE_IDS = 500;
const MAX_NOTE_LENGTH = 255;

const bad = (error: string, field?: string) =>
  NextResponse.json(field ? { error, field } : { error }, { status: 400 });

const positiveInt = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;

/** Převod naskenovaného kódu: `room_open` přijme jen místnost, `scan` jen položku. */
async function resolveCode(code: string, target: "room" | "item"): Promise<number | NextResponse> {
  const { resolution } = await resolveScanCode(code, target);
  if (target === "room" && resolution.type === "room") return resolution.roomId;
  if (target === "item" && resolution.type === "item") return resolution.itemId;
  switch (resolution.type) {
    case "wrong_kind":
      return NextResponse.json(
        {
          error:
            resolution.found === "item"
              ? "Toto je kód položky. Nejdřív naskenujte QR místnosti."
              : "Toto je QR kód místnosti. Místnost otevřete skenem místnosti.",
          field: "code",
          code: resolution.found === "item" ? FIELD_ERROR_CODES.itemCode : FIELD_ERROR_CODES.roomQr,
        },
        { status: 400 }
      );
    case "qr_pool":
      return bad("Tento kód z fondu QR ještě není přiřazený žádné položce.", "code");
    case "ambiguous":
      return bad("Kód není jednoznačný.", "code");
    default:
      return NextResponse.json(
        { error: target === "room" ? "Místnost nenalezena" : "Položka nenalezena", field: "code" },
        { status: 404 }
      );
  }
}

/** Terénní akce inventury skupiny: místnosti, sken, počet, ruční nález, doklad, zápis místnosti. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);

  const rawId = (await params).id;
  const id = /^\d+$/.test(rawId) ? parseInt(rawId, 10) : NaN;
  if (Number.isNaN(id) || id <= 0) return bad("Neplatné ID");

  const inventory = await prisma.equipment_inventories.findUnique({
    where: { id },
    select: { id: true, campaign_id: true, scope_id: true },
  });
  if (!inventory) return NextResponse.json({ error: "Inventura nenalezena" }, { status: 404 });
  if (inventory.campaign_id == null) {
    return NextResponse.json({ error: "Tato inventura nepatří do inventarizace." }, { status: 409 });
  }
  const categoryId = inventory.scope_id;
  if (categoryId == null || !(await canWriteEquipment(userId, categoryId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) {
    return bad("Neznámá akce", "action");
  }

  // Zobrazená otevřená místnost (volitelné): scan, room_close, count a manual_found ji ověří v transakci.
  let roomId: number | undefined;
  if (body?.roomId !== undefined && body?.roomId !== null) {
    const parsed = positiveInt(body.roomId);
    if (parsed == null) return bad("Neplatná místnost", "roomId");
    roomId = parsed;
  }

  // Validace vstupu a převod kódu ještě před transakcí (zámek inventury se drží co nejkratší dobu).
  let run: (tx: PrismaTransactionClient, inv: FieldInventory) => Promise<FieldActionResult>;
  switch (action as Action) {
    case "room_open":
    case "scan": {
      const code = typeof body?.code === "string" ? body.code.trim() : "";
      if (!code) return bad("Chybí kód", "code");
      if (code.length > MAX_CODE_LENGTH) return bad("Kód je příliš dlouhý", "code");
      const target = action === "room_open" ? "room" : "item";
      const resolved = await resolveCode(code, target);
      if (resolved instanceof NextResponse) return resolved;
      run =
        action === "room_open"
          ? (tx, inv) => fieldRoomOpen(tx, inv, userId, resolved)
          : (tx, inv) => fieldScan(tx, inv, userId, resolved, roomId);
      break;
    }
    case "room_close":
      run = (tx, inv) => fieldRoomClose(tx, inv, userId, roomId);
      break;
    case "count": {
      const lineId = positiveInt(body?.lineId);
      if (lineId == null) return bad("Neplatný řádek inventury", "lineId");
      const qty = validateCountedQty(body?.countedQty);
      if (!qty.ok) return bad(qty.error, "countedQty");
      run = (tx, inv) => fieldCount(tx, inv, userId, lineId, qty.value, roomId);
      break;
    }
    case "manual_found":
    case "assign_room": {
      const lineId = positiveInt(body?.lineId);
      if (lineId == null) return bad("Neplatný řádek inventury", "lineId");
      run =
        action === "manual_found"
          ? (tx, inv) => fieldManualFound(tx, inv, userId, lineId, roomId)
          : (tx, inv) => fieldAssignRoom(tx, inv, userId, lineId);
      break;
    }
    case "document_verify": {
      const rawIds = body?.lineIds;
      if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_LINE_IDS) {
        return bad(`Vyberte 1 až ${MAX_LINE_IDS} řádků.`, "lineIds");
      }
      const ids = rawIds.map(positiveInt);
      if (ids.some((v) => v == null)) return bad("Neplatný výběr řádků.", "lineIds");
      const lineIds = [...new Set(ids as number[])];
      const note = typeof body?.note === "string" ? body.note.trim() : "";
      if (note.length < 1 || note.length > MAX_NOTE_LENGTH) {
        return bad(`Doklad je povinný (nejvýš ${MAX_NOTE_LENGTH} znaků).`, "note");
      }
      run = (tx, inv) => fieldDocumentVerify(tx, inv, userId, lineIds, note);
      break;
    }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const locked = await lockFieldInventory(tx, id);
        if ("error" in locked) return locked.error;
        return run(tx, { id, categoryId, method: locked.method });
      },
      { maxWait: 5000, timeout: 15000 }
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    console.error(`inventories/${id}/field ${action}:`, e);
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2028" || e.code === "P2034")) {
      return NextResponse.json({ error: "Server je teď vytížený. Nic se neuložilo — zkuste to znovu." }, { status: 503 });
    }
    return NextResponse.json({ error: "Akci se nepodařilo uložit." }, { status: 500 });
  }
}
