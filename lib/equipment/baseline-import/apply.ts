/**
 * Převzetí stavu majetku — provedení vybraných řádků po dávkách.
 *
 * Každá dávka běží ve vlastní transakci: plán se přepočítá nad stavem DB v transakci
 * (klientovi ani náhledu se nevěří), provedou se jen řádky ve stavu `apply` a každý zápis
 * je podmíněný na očekávané staré hodnoty — opakované spuštění nic nezdvojí a položka
 * změněná mezitím se přeskočí. Bez notifikací; souhrnný audit v téže transakci.
 */

import type { Prisma } from "@prisma/client";
import { prisma, type PrismaTransactionClient } from "@/lib/db";
import { allocateAssetTags, isRetryableAllocationError, lockAssetTagSeries } from "@/lib/equipment/asset-number";
import { logEquipmentAudit } from "@/lib/equipment/audit";
import { generateUniqueEqQrCode } from "@/lib/equipment/qr";
import { transferInTx } from "@/lib/equipment/room-transfer";
import { TRANSFER_SOURCE_IMPORT } from "@/lib/equipment/transfer-source";
import { EQUIPMENT_ITEM_STATUS } from "@/lib/equipment-status";
import { loadBaselineContext } from "./load";
import { baselineOriginNote, planBaselineImport } from "./plan";
import type { BaselineAction, BaselinePlanRow, BaselineRow } from "./types";

export const BASELINE_BATCH_SIZE = 200;
/** Výchozí poznámka historie umístění/přesunu, když řádek nemá vlastní. */
export const BASELINE_DEFAULT_TRANSFER_NOTE = "Inventura k 30. 9. 2026";
const CREATE_TRANSFER_NOTE = "Založeno převzetím stavu";
const CHANGED = "Položka se mezitím změnila";
const TX_OPTIONS = { maxWait: 10000, timeout: 60000 };
const MAX_ATTEMPTS = 3;

export type BaselineSkipped = { rowNumber: number; reason: string };
export type BaselineBatchResult = { applied: BaselinePlanRow[]; skipped: BaselineSkipped[] };
export type BaselineImportResult = { applied: number; skipped: BaselineSkipped[]; failedBatch: number | null };

/**
 * Pořadí provádění: doplnění a opravy před vyřazením, aby `doplnit` téže položky
 * nenarazil na vyřazení z dřívější dávky. V rámci akce pořadí podle čísla řádku.
 */
const ACTION_ORDER: BaselineAction[] = ["doplnit", "kusy", "umistit", "presunout", "zalozit", "vyradit", "rozhodnout"];

export function sortBaselineRowsForApply(rows: BaselineRow[]): BaselineRow[] {
  const rank = (a: BaselineAction) => ACTION_ORDER.indexOf(a);
  return [...rows].sort((a, b) => rank(a.action) - rank(b.action) || a.rowNumber - b.rowNumber);
}

function skipReason(r: BaselinePlanRow): string {
  if (r.state === "unchanged") return "Beze změny — už provedeno";
  if (r.state === "decide") return "K rozhodnutí — import řádek neprovádí";
  return r.conflicts.length ? r.conflicts.join("; ") : "Konflikt";
}

/** "yyyy-mm-dd" → půlnoc UTC (sloupce DATE i datum v historii). */
const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
const transferNote = (row: BaselineRow) => row.note?.trim() || BASELINE_DEFAULT_TRANSFER_NOTE;

const NOT_DISPOSED: Prisma.equipment_itemsWhereInput = {
  OR: [{ status: null }, { status: { not: EQUIPMENT_ITEM_STATUS.VYRAZENO } }],
};

/** Pole, která `doplnit` smí vyplnit; text se bere za prázdný i jako "". */
const FILL_FIELDS: Record<string, "price" | "date" | "text"> = {
  purchase_price: "price",
  purchase_date: "date",
  in_service_date: "date",
  cost_center: "text",
  gl_account: "text",
  origin_note: "text",
};

type Ctx = { tx: PrismaTransactionClient; userId: number };

async function applyFill({ tx }: Ctx, row: BaselinePlanRow, itemId: number): Promise<boolean> {
  const conditions: Prisma.equipment_itemsWhereInput[] = [NOT_DISPOSED];
  const data: Record<string, unknown> = { updated_at: new Date() };
  for (const [field, change] of Object.entries(row.changes)) {
    const kind = FILL_FIELDS[field];
    if (!kind) throw new Error(`Převzetí stavu: nečekané pole ${field}`);
    conditions.push(kind === "text" ? { OR: [{ [field]: null }, { [field]: "" }] } : { [field]: null });
    data[field] = kind === "date" ? toDate(String(change.to)) : change.to;
  }
  const res = await tx.equipment_items.updateMany({
    where: { id: itemId, AND: conditions },
    data: data as Prisma.equipment_itemsUncheckedUpdateManyInput,
  });
  return res.count === 1;
}

/** První umístění (položka bez místnosti): historie „Z původní evidence“ bez protokolu. */
async function applyPlace({ tx, userId }: Ctx, row: BaselinePlanRow, itemId: number, roomId: number): Promise<boolean> {
  const res = await tx.equipment_items.updateMany({
    where: { id: itemId, room_id: null, AND: [NOT_DISPOSED] },
    data: { room_id: roomId, updated_at: new Date() },
  });
  if (res.count !== 1) return false;
  await tx.equipment_location_history.create({
    data: {
      equipment_id: itemId,
      from_room_id: null,
      to_room_id: roomId,
      transferred_by: userId,
      transferred_at: row.date ? toDate(row.date) : new Date(),
      source: TRANSFER_SOURCE_IMPORT,
      notes: transferNote(row),
    },
  });
  return true;
}

/** Přesun položky s místností: řádek se nejdřív podmíněně zamkne, pak přesun s protokolem. */
async function applyMove({ tx, userId }: Ctx, row: BaselinePlanRow, itemId: number, roomId: number): Promise<boolean> {
  const fromRoomId = row.changes.room_id?.from;
  if (typeof fromRoomId !== "number") return false;
  const guard = await tx.equipment_items.updateMany({
    where: { id: itemId, room_id: fromRoomId, AND: [NOT_DISPOSED] },
    data: { updated_at: new Date() },
  });
  if (guard.count !== 1) return false;
  await transferInTx(tx, {
    equipmentId: itemId,
    toRoomId: roomId,
    userId,
    source: "bulk",
    notes: transferNote(row),
    transferredAt: row.date ? toDate(row.date) : undefined,
  });
  return true;
}

async function applyQuantity({ tx }: Ctx, row: BaselinePlanRow, itemId: number): Promise<boolean> {
  const change = row.changes.quantity;
  if (typeof change?.from !== "number" || typeof change.to !== "number") return false;
  const res = await tx.equipment_items.updateMany({
    where: { id: itemId, quantity: change.from, AND: [NOT_DISPOSED] },
    data: { quantity: change.to, updated_at: new Date() },
  });
  return res.count === 1;
}

type DisposalNow = { disposal_reason: string | null; disposal_document: string | null };

/**
 * Vyřazení celé položky: jen aktivní (ne vyřazená, přiřazená ani v servisu), bez otevřeného
 * přiřazení a se stejným počtem kusů. Změny pro audit nesou skutečné staré hodnoty z DB.
 */
async function applyDispose(
  { tx }: Ctx,
  row: BaselinePlanRow,
  itemId: number,
  now: DisposalNow | undefined
): Promise<boolean> {
  if (!now || !row.date) return false;
  const res = await tx.equipment_items.updateMany({
    where: {
      id: itemId,
      AND: [
        {
          OR: [
            { status: null },
            {
              status: {
                notIn: [
                  EQUIPMENT_ITEM_STATUS.VYRAZENO,
                  EQUIPMENT_ITEM_STATUS.PRIRAZENO,
                  "p_i_azeno", // starší zápis „přiřazeno“ (isEquipmentAssignedStatus)
                  EQUIPMENT_ITEM_STATUS.SERVIS,
                ],
              },
            },
          ],
        },
        { equipment_assignments: { none: { returned_at: null } } },
        { disposal_reason: now.disposal_reason },
        { disposal_document: now.disposal_document },
        ...(row.quantity != null ? [{ quantity: row.quantity }] : []),
      ],
    },
    data: {
      status: EQUIPMENT_ITEM_STATUS.VYRAZENO,
      disposed_at: toDate(row.date),
      ...(row.reason ? { disposal_reason: row.reason } : {}),
      ...(row.document ? { disposal_document: row.document } : {}),
      updated_at: new Date(),
    },
  });
  if (res.count !== 1) return false;
  if (row.changes.disposal_reason) row.changes.disposal_reason.from = now.disposal_reason;
  if (row.changes.disposal_document) row.changes.disposal_document.from = now.disposal_document;
  return true;
}

async function applyCreate(
  { tx, userId }: Ctx,
  row: BaselinePlanRow,
  allocatedTag: string | undefined
): Promise<number | null> {
  let assetTag = row.assetTag;
  if (assetTag) {
    // Fond QR drží i inventární čísla (jako POST /api/equipment) — plán ho nevidí.
    if ((await tx.equipment_qr_pool.count({ where: { asset_tag: assetTag } })) > 0) return null;
  } else {
    if (!allocatedTag) throw new Error("Převzetí stavu: chybí přidělené inventární číslo");
    assetTag = allocatedTag;
  }
  if (!row.name || row.categoryId == null) throw new Error("Převzetí stavu: založení bez názvu nebo skupiny");

  const qrCode = await generateUniqueEqQrCode();
  const created = await tx.equipment_items.create({
    data: {
      name: row.name,
      category_id: row.categoryId,
      asset_tag: assetTag,
      qr_code: qrCode,
      quantity: row.quantity ?? 1,
      purchase_price: row.unitPrice,
      purchase_date: row.purchaseDate ? toDate(row.purchaseDate) : null,
      in_service_date: row.inServiceDate ? toDate(row.inServiceDate) : null,
      cost_center: row.costCenter,
      gl_account: row.glAccount,
      invoice_number: row.document,
      supplier: row.supplier,
      origin_note: baselineOriginNote(row.source, row.note),
      // Nová položka je vždy skladem; stav mění jen akce.
      status: EQUIPMENT_ITEM_STATUS.SKLADEM,
      room_id: row.roomId,
    },
    select: { id: true },
  });
  if (row.roomId != null) {
    await tx.equipment_location_history.create({
      data: {
        equipment_id: created.id,
        from_room_id: null,
        to_room_id: row.roomId,
        transferred_by: userId,
        transferred_at: row.date ? toDate(row.date) : new Date(),
        source: TRANSFER_SOURCE_IMPORT,
        notes: CREATE_TRANSFER_NOTE,
      },
    });
  }
  row.changes.asset_tag = { from: null, to: assetTag };
  row.changes.qr_code = { from: null, to: qrCode };
  return created.id;
}

/**
 * Jedna dávka uvnitř transakce volajícího. Když dávka zakládá položky, je PRVNÍM příkazem
 * zámek číselné řady; plán se pak počítá až nad stavem viděným po zámku.
 */
export async function applyBaselineBatch(
  tx: PrismaTransactionClient,
  rows: BaselineRow[],
  userId: number,
  fileName: string
): Promise<BaselineBatchResult> {
  const creates = rows.some((r) => r.action === "zalozit");
  const series = creates ? await lockAssetTagSeries(tx) : undefined;
  const tags = rows.map((r) => r.assetTag).filter((t): t is string => t != null);
  const ctx = await loadBaselineContext(tx, tags, series !== undefined ? { series } : undefined);
  const plan = planBaselineImport(rows, ctx);

  const applied: BaselinePlanRow[] = [];
  const skipped: BaselineSkipped[] = [];
  const todo = plan.rows.filter((r) => {
    if (r.state === "apply") return true;
    skipped.push({ rowNumber: r.rowNumber, reason: skipReason(r) });
    return false;
  });

  const untagged = todo.filter((r) => r.action === "zalozit" && !r.assetTag);
  const newTags = untagged.length ? await allocateAssetTags(tx, untagged.length) : [];
  const tagFor = new Map(untagged.map((r, i) => [r.rowNumber, newTags[i]]));

  const disposeIds = todo.filter((r) => r.action === "vyradit" && r.itemId != null).map((r) => r.itemId!);
  const disposalNow = new Map<number, DisposalNow>(
    disposeIds.length
      ? (
          await tx.equipment_items.findMany({
            where: { id: { in: disposeIds } },
            select: { id: true, disposal_reason: true, disposal_document: true },
          })
        ).map((i) => [i.id, { disposal_reason: i.disposal_reason, disposal_document: i.disposal_document }])
      : []
  );

  const c: Ctx = { tx, userId };
  for (const row of todo) {
    let ok: boolean;
    if (row.action === "zalozit") {
      const id = await applyCreate(c, row, tagFor.get(row.rowNumber));
      if (id == null) {
        skipped.push({ rowNumber: row.rowNumber, reason: "Inventární číslo už existuje" });
        continue;
      }
      row.itemId = id;
      ok = true;
    } else {
      const itemId = row.itemId;
      if (itemId == null) throw new Error("Převzetí stavu: řádek bez položky");
      if (row.action === "doplnit") ok = await applyFill(c, row, itemId);
      else if (row.action === "kusy") ok = await applyQuantity(c, row, itemId);
      else if (row.action === "vyradit") ok = await applyDispose(c, row, itemId, disposalNow.get(itemId));
      else if (row.roomId != null && row.moveKind === "place") ok = await applyPlace(c, row, itemId, row.roomId);
      else if (row.roomId != null && row.moveKind === "move") ok = await applyMove(c, row, itemId, row.roomId);
      else ok = false;
    }
    if (ok) applied.push(row);
    else skipped.push({ rowNumber: row.rowNumber, reason: CHANGED });
  }

  if (applied.length > 0) {
    const counts: Partial<Record<BaselineAction, number>> = {};
    for (const r of applied) counts[r.action] = (counts[r.action] ?? 0) + 1;
    await logEquipmentAudit(
      {
        userId,
        action: "item_baseline_import",
        tableName: "equipment_items",
        detail: {
          fileName,
          counts: { applied: counts, skipped: skipped.length },
          rows: applied.map((r) => ({ rowNumber: r.rowNumber, action: r.action, itemId: r.itemId, changes: r.changes })),
        },
      },
      tx
    );
  }
  skipped.sort((a, b) => a.rowNumber - b.rowNumber);
  return { applied, skipped };
}

/**
 * Provede vybrané řádky (podle čísla řádku) po dávkách `BASELINE_BATCH_SIZE`, každou ve vlastní
 * transakci. Chyba dávky zastaví zbytek: předchozí dávky zůstanou zapsané, řádky od chybné dávky
 * dál se vrátí jako přeskočené a `failedBatch` nese číslo dávky (od 1). Opakované spuštění je
 * bezpečné — hotové řádky vyjdou „beze změny“.
 */
export async function applyBaselineImport(
  rows: BaselineRow[],
  selected: Set<number>,
  userId: number,
  fileName: string
): Promise<BaselineImportResult> {
  const chosen = sortBaselineRowsForApply(rows.filter((r) => selected.has(r.rowNumber)));
  const batches: BaselineRow[][] = [];
  for (let i = 0; i < chosen.length; i += BASELINE_BATCH_SIZE) batches.push(chosen.slice(i, i + BASELINE_BATCH_SIZE));

  let applied = 0;
  const skipped: BaselineSkipped[] = [];
  for (let b = 0; b < batches.length; b++) {
    try {
      const res = await runBatch(batches[b], userId, fileName);
      applied += res.applied.length;
      skipped.push(...res.skipped);
    } catch (e) {
      console.error(`Převzetí stavu: dávka ${b + 1} selhala`, e);
      const reason = `Neprovedeno — zápis se zastavil na chybě v dávce ${b + 1}`;
      for (const rest of batches.slice(b)) for (const r of rest) skipped.push({ rowNumber: r.rowNumber, reason });
      return { applied, skipped, failedBatch: b + 1 };
    }
  }
  return { applied, skipped, failedBatch: null };
}

/** Dávka v transakci; souběh při přidělování čísel / deadlock → celou dávku zopakovat. */
async function runBatch(rows: BaselineRow[], userId: number, fileName: string): Promise<BaselineBatchResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction((tx) => applyBaselineBatch(tx, rows, userId, fileName), TX_OPTIONS);
    } catch (e) {
      if (attempt < MAX_ATTEMPTS && isRetryableAllocationError(e)) continue;
      throw e;
    }
  }
}
