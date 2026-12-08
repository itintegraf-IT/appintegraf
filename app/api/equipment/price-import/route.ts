import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma, type PrismaTransactionClient } from "@/lib/db";
import { canAdministerEquipment } from "@/lib/equipment/access";
import { logEquipmentAudit } from "@/lib/equipment/audit";
import {
  parseGenPriceSheet,
  planPriceImport,
  type PricePlan,
  type PricePlanRow,
  type PriceSheetResult,
} from "@/lib/equipment/price-import";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ITEM_IDS = 20000;
/** Položek v jednom souhrnném záznamu auditu (drží velikost záznamu rozumnou). */
const AUDIT_CHUNK = 500;

type Mode = "preview" | "apply";

function bad(error: string, field: string) {
  return NextResponse.json({ error, field }, { status: 400 });
}

function toIsoDate(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function fromIsoDate(s: string | null): Date | null {
  return s ? new Date(`${s}T00:00:00.000Z`) : null;
}

/** Výběr položek z formuláře: JSON pole kladných celých čísel bez opakování. */
function parseItemIds(raw: FormDataEntryValue | null): number[] | null {
  if (typeof raw !== "string") return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ITEM_IDS) return null;
  const seen = new Set<number>();
  for (const v of value) {
    if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || seen.has(v)) return null;
    seen.add(v);
  }
  return [...seen];
}

type Db = Pick<PrismaTransactionClient, "equipment_items">;

async function loadPlan(db: Db, sheet: PriceSheetResult) {
  const rows = await db.equipment_items.findMany({
    where: { asset_tag: { not: null } },
    select: { id: true, name: true, asset_tag: true, purchase_price: true, purchase_date: true },
  });
  const plan = planPriceImport(
    sheet.rows,
    rows.map((r) => ({
      id: r.id,
      asset_tag: r.asset_tag,
      purchase_price: r.purchase_price == null ? null : r.purchase_price.toFixed(2),
      purchase_date: toIsoDate(r.purchase_date),
    })),
    { excludeTags: sheet.errors.flatMap((e) => (e.assetTag ? [e.assetTag] : [])) }
  );
  return { plan, names: new Map(rows.map((r) => [r.id, r.name])) };
}

function previewBody(fileName: string, sheet: PriceSheetResult, plan: PricePlan, names: Map<number, string>) {
  return {
    fileName,
    columns: sheet.columns,
    matched: plan.matched.map((m) => ({ ...m, itemName: names.get(m.itemId) ?? "" })),
    unmatched: plan.unmatched,
    duplicates: plan.duplicates,
    ambiguous: plan.ambiguous,
    errors: sheet.errors.map(({ rowNumber, error, assetTag }) => ({ rowNumber, error, assetTag: assetTag ?? null })),
    unchangedCount: plan.unchanged.length,
  };
}

type ApplyResult = {
  applied: number;
  skipped: { notInPlan: number[]; conflict: number[]; changed: number[] };
};

async function applyPlan(
  tx: PrismaTransactionClient,
  sheet: PriceSheetResult,
  itemIds: number[],
  overwrite: boolean,
  userId: number,
  fileName: string
): Promise<ApplyResult> {
  // Plán znovu nad daty v transakci — ceny vždy ze souboru na serveru, nikdy od klienta.
  const { plan } = await loadPlan(tx, sheet);
  const planned = new Map(plan.matched.map((m) => [m.itemId, m]));
  const skipped: ApplyResult["skipped"] = { notInPlan: [], conflict: [], changed: [] };
  const applied: PricePlanRow[] = [];

  for (const id of [...itemIds].sort((a, b) => a - b)) {
    const step = planned.get(id);
    if (!step) {
      skipped.notInPlan.push(id);
      continue;
    }
    if (step.conflict && !overwrite) {
      skipped.conflict.push(id);
      continue;
    }
    // Podmíněný zápis: jen když položka má pořád hodnoty, ze kterých plán vycházel.
    const res = await tx.equipment_items.updateMany({
      where: { id, purchase_price: step.oldPrice, purchase_date: fromIsoDate(step.oldDate) },
      data: { purchase_price: step.newPrice, purchase_date: fromIsoDate(step.newDate), updated_at: new Date() },
    });
    if (res.count !== 1) {
      skipped.changed.push(id);
      continue;
    }
    applied.push(step);
  }

  const parts = Math.ceil(applied.length / AUDIT_CHUNK);
  for (let p = 0; p < parts; p++) {
    const chunk = applied.slice(p * AUDIT_CHUNK, (p + 1) * AUDIT_CHUNK);
    await logEquipmentAudit(
      {
        userId,
        action: "item_price_import",
        tableName: "equipment_items",
        detail: {
          source: "ABRA Gen",
          fileName,
          count: applied.length,
          overwrite,
          conflictsOverwritten: applied.filter((a) => a.conflict).length,
          skipped: {
            notInPlan: skipped.notInPlan.length,
            conflict: skipped.conflict.length,
            changed: skipped.changed.length,
          },
          part: p + 1,
          parts,
          items: chunk.map((a) => ({
            itemId: a.itemId,
            assetTag: a.assetTag,
            purchase_price: a.newPrice,
            purchase_date: a.newDate,
          })),
        },
        oldValues: {
          items: chunk.map((a) => ({ itemId: a.itemId, purchase_price: a.oldPrice, purchase_date: a.oldDate })),
        },
      },
      tx
    );
  }
  return { applied: applied.length, skipped };
}

/**
 * Import cen z exportu ABRA Gen. `mode=preview` vrátí plán, `mode=apply` zapíše vybrané položky.
 * Soubor se posílá i při provedení — plán se počítá znovu na serveru.
 * Během probíhající inventarizace povoleno (ceny jdou do soupisu až snímkem při schválení).
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canAdministerEquipment(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return bad("Nahrajte soubor Excel (.xlsx, .xls)", "file");
  }
  const modeRaw = formData.get("mode");
  if (modeRaw !== "preview" && modeRaw !== "apply") return bad("Neznámý režim importu", "mode");
  const mode: Mode = modeRaw;

  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return bad("Nahrajte soubor Excel (.xlsx, .xls)", "file");
  const fileName = file.name.slice(0, 200);
  const lower = fileName.toLowerCase();
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) return bad("Povolené formáty: .xlsx, .xls", "file");
  if (file.size > MAX_FILE_BYTES) return bad("Soubor je větší než 10 MB.", "file");

  let itemIds: number[] = [];
  let overwrite = false;
  if (mode === "apply") {
    const ids = parseItemIds(formData.get("itemIds"));
    if (!ids) return bad("Neplatný výběr položek", "itemIds");
    itemIds = ids;
    const ow = formData.get("overwrite");
    if (ow !== null && ow !== "true" && ow !== "false") return bad("Neplatná volba přepisu cen", "overwrite");
    overwrite = ow === "true";
  }

  try {
    const sheet = parseGenPriceSheet(Buffer.from(await file.arrayBuffer()));
    if (sheet.fileError) return bad(sheet.fileError, "file");

    if (mode === "preview") {
      const { plan, names } = await loadPlan(prisma, sheet);
      return NextResponse.json(previewBody(fileName, sheet, plan, names));
    }

    const result = await prisma.$transaction(
      (tx) => applyPlan(tx, sheet, itemIds, overwrite, userId, fileName),
      { maxWait: 5000, timeout: 120000 }
    );
    return NextResponse.json(result);
  } catch (e) {
    console.error(`[equipment/price-import/${mode}]`, e);
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2028" || e.code === "P2034")) {
      return NextResponse.json({ error: "Server je teď vytížený. Nic se nezměnilo — zkuste to znovu." }, { status: 503 });
    }
    return NextResponse.json(
      { error: mode === "apply" ? "Import cen se nepodařil. Nic se nezměnilo." : "Soubor se nepodařilo zpracovat." },
      { status: 500 }
    );
  }
}
