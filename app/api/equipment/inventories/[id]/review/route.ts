import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma, type PrismaTransactionClient } from "@/lib/db";
import { canManageRegister, canWriteEquipment } from "@/lib/equipment/access";
import {
  lockReviewInventory,
  reviewApprove,
  reviewExplain,
  reviewReturn,
  reviewSubmit,
  type ProposedAction,
  type ReviewActionResult,
  type ReviewActor,
  type ReviewInventory,
} from "@/lib/equipment/inventory-review-actions";

const ACTIONS = ["explain", "submit", "return", "approve"] as const;
type Action = (typeof ACTIONS)[number];

const MAX_TEXT_LENGTH = 500;
const PROPOSED_ACTIONS: readonly ProposedAction[] = ["dispose", "move"];

const bad = (error: string, field?: string) =>
  NextResponse.json(field ? { error, field } : { error }, { status: 400 });

const positiveInt = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;

/** Rozdíly, odevzdání, vrácení a schválení inventury skupiny. */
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
  // Právo zápisu do skupiny zahrnuje i správu evidence — bez něj nemá smysl žádná akce.
  const categoryId = inventory.scope_id;
  const canWrite = categoryId != null && (await canWriteEquipment(userId, categoryId));
  if (!canWrite) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }
  const actor: ReviewActor = { userId, canWrite, isManager: await canManageRegister(userId) };

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) {
    return bad("Neznámá akce", "action");
  }

  // Validace vstupu ještě před transakcí (zámek inventury se drží co nejkratší dobu).
  let run: (tx: PrismaTransactionClient, inv: ReviewInventory) => Promise<ReviewActionResult>;
  switch (action as Action) {
    case "explain": {
      const lineId = positiveInt(body?.lineId);
      if (lineId == null) return bad("Neplatný řádek inventury", "lineId");
      const explanation = typeof body?.explanation === "string" ? body.explanation.trim() : "";
      if (explanation.length < 1 || explanation.length > MAX_TEXT_LENGTH) {
        return bad(`Vysvětlení je povinné (nejvýš ${MAX_TEXT_LENGTH} znaků).`, "explanation");
      }
      const rawProposed = body?.proposedAction;
      let proposed: ProposedAction | null | undefined;
      if (rawProposed === undefined || rawProposed === null) {
        proposed = rawProposed;
      } else if (typeof rawProposed === "string" && (PROPOSED_ACTIONS as readonly string[]).includes(rawProposed)) {
        proposed = rawProposed as ProposedAction;
      } else {
        return bad("Neplatný návrh řešení.", "proposedAction");
      }
      run = (tx, inv) => reviewExplain(tx, inv, actor, lineId, explanation, proposed);
      break;
    }
    case "submit":
      run = (tx, inv) => reviewSubmit(tx, inv, actor);
      break;
    case "return": {
      const note = typeof body?.note === "string" ? body.note.trim() : "";
      if (note.length < 1 || note.length > MAX_TEXT_LENGTH) {
        return bad(`Důvod vrácení je povinný (nejvýš ${MAX_TEXT_LENGTH} znaků).`, "note");
      }
      run = (tx, inv) => reviewReturn(tx, inv, actor, note);
      break;
    }
    case "approve":
      run = (tx, inv) => reviewApprove(tx, inv, actor);
      break;
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const locked = await lockReviewInventory(tx, id);
        if (!locked) return { status: 404, body: { error: "Inventura nenalezena" } } satisfies ReviewActionResult;
        return run(tx, locked);
      },
      // Schválení zapisuje snímek každého řádku (stovky až tisíce) — delší limit jako spuštění inventarizace.
      action === "approve" ? { maxWait: 5000, timeout: 120000 } : { maxWait: 5000, timeout: 15000 }
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    console.error(`inventories/${id}/review ${action}:`, e);
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2028" || e.code === "P2034")) {
      return NextResponse.json({ error: "Server je teď vytížený. Nic se neuložilo — zkuste to znovu." }, { status: 503 });
    }
    return NextResponse.json({ error: "Akci se nepodařilo uložit." }, { status: 500 });
  }
}
