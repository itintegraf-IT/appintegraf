/**
 * Převzetí stavu majetku — načtení snímku DB pro plánovač (`planBaselineImport`).
 * Náhled i zápis čtou celý snímek (evidence má řádově tisíc položek); zápis (apply.ts) ho
 * čte znovu uvnitř každé dávky a řadu předá zamčenou (`lockAssetTagSeries` jako první příkaz).
 * Celý snímek = párování podle normalizovaného čísla (mezery, velikost písmen) je stejné
 * v náhledu i v zápisu.
 */

import type { Prisma } from "@prisma/client";
import type { PrismaTransactionClient } from "@/lib/db";
import { maxSeriesTagInDb, readAssetTagSeries, type AssetTagSeries } from "@/lib/equipment/asset-number";
import { baselineImportMarker } from "./plan";
import type { BaselineDbContext, BaselineDbItem } from "./types";

/** Začátek značky `[import:<Zdroj>]` (formát drží `baselineImportMarker`). */
const IMPORT_MARKER_PREFIX = baselineImportMarker("").slice(0, -1);

const ITEMS_WHERE: Prisma.equipment_itemsWhereInput = {
  OR: [{ asset_tag: { not: null } }, { origin_note: { startsWith: IMPORT_MARKER_PREFIX } }],
};

const ITEM_SELECT = {
  id: true,
  asset_tag: true,
  name: true,
  status: true,
  room_id: true,
  quantity: true,
  purchase_price: true,
  purchase_date: true,
  in_service_date: true,
  cost_center: true,
  gl_account: true,
  invoice_number: true,
  supplier: true,
  origin_note: true,
  disposed_at: true,
  disposal_reason: true,
  disposal_document: true,
  equipment_assignments: { where: { returned_at: null }, select: { id: true }, take: 1 },
} satisfies Prisma.equipment_itemsSelect;

const isoDate = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** Decimal(10,2) → "1234.50" (stejný tvar jako ceny z balíčku). */
function priceText(v: { toFixed(digits: number): string } | string | null): string | null {
  if (v == null) return null;
  return typeof v === "string" ? v : v.toFixed(2);
}

/**
 * Snímek DB pro plán: všechny položky s inventárním číslem nebo se značkou importu (s otevřeným
 * přiřazením, důvodem a dokladem vyřazení), místnosti, aktivní skupiny, řada a nejvyšší číslo
 * řady (i z fondu QR).
 *
 * `options.series` = řada už zamčená volajícím (`lockAssetTagSeries`) uvnitř zápisové
 * transakce; jinak se jen přečte (`readAssetTagSeries`).
 */
export async function loadBaselineContext(
  db: PrismaTransactionClient,
  options?: { series: AssetTagSeries | null }
): Promise<BaselineDbContext> {
  const rows = await db.equipment_items.findMany({ where: ITEMS_WHERE, select: ITEM_SELECT });
  const items: BaselineDbItem[] = rows.map((r) => ({
    id: r.id,
    asset_tag: r.asset_tag,
    name: r.name,
    status: r.status,
    room_id: r.room_id,
    quantity: r.quantity,
    purchase_price: priceText(r.purchase_price),
    purchase_date: isoDate(r.purchase_date),
    in_service_date: isoDate(r.in_service_date),
    cost_center: r.cost_center,
    gl_account: r.gl_account,
    invoice_number: r.invoice_number,
    supplier: r.supplier,
    origin_note: r.origin_note,
    disposed_at: isoDate(r.disposed_at),
    disposal_reason: r.disposal_reason,
    disposal_document: r.disposal_document,
    hasOpenAssignment: r.equipment_assignments.length > 0,
  }));

  const rooms = await db.equipment_rooms.findMany({ select: { id: true, code: true, name: true, is_active: true } });
  // Do neaktivní skupiny se nezakládá (v aplikaci by položka „zmizela“).
  const categories = await db.equipment_categories.findMany({
    where: { OR: [{ is_active: true }, { is_active: null }] },
    select: { id: true, name: true },
  });
  const series = options ? options.series : await readAssetTagSeries(db);

  return { items, rooms, categories, series, maxSeriesTagInDb: await maxSeriesTagInDb(db) };
}
