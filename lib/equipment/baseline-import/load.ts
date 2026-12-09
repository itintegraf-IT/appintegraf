/**
 * Převzetí stavu majetku — načtení snímku DB pro plánovač (`planBaselineImport`).
 * Náhled čte celý snímek; zápis (apply.ts) ho čte znovu uvnitř transakce, zúžený na
 * inventární čísla dávky, a řadu předá zamčenou (`lockAssetTagSeries` jako první příkaz).
 */

import type { Prisma } from "@prisma/client";
import type { PrismaTransactionClient } from "@/lib/db";
import { maxSeriesTagInDb, readAssetTagSeries, type AssetTagSeries } from "@/lib/equipment/asset-number";
import { normalizeAssetTagKey } from "@/lib/equipment/price-import";
import { baselineImportMarker } from "./plan";
import type { BaselineDbContext, BaselineDbItem } from "./types";

/** Začátek značky `[import:<Zdroj>]` (formát drží `baselineImportMarker`). */
const IMPORT_MARKER_PREFIX = baselineImportMarker("").slice(0, -1);

/**
 * Bílé znaky, které `normalizeAssetTagKey` z čísla odstraní. Číslo uložené v zobrazovacím
 * tvaru („100 001“) se v DB podle normalizovaného klíče nenajde — položky s mezerou v čísle
 * se proto načtou vždy a spáruje je až plánovač.
 */
const TAG_WHITESPACE = [" ", " ", " ", "\t", "\n", "\r"];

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
  equipment_assignments: { where: { returned_at: null }, select: { id: true }, take: 1 },
} satisfies Prisma.equipment_itemsSelect;

const isoDate = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** Decimal(10,2) → "1234.50" (stejný tvar jako ceny z balíčku). */
function priceText(v: { toFixed(digits: number): string } | string | null): string | null {
  if (v == null) return null;
  return typeof v === "string" ? v : v.toFixed(2);
}

function itemsWhere(assetTags: string[] | undefined): Prisma.equipment_itemsWhereInput {
  const marked: Prisma.equipment_itemsWhereInput = { origin_note: { startsWith: IMPORT_MARKER_PREFIX } };
  if (!assetTags) return { OR: [{ asset_tag: { not: null } }, marked] };
  const tags = new Set<string>();
  for (const t of assetTags) {
    const raw = t.trim();
    if (raw) tags.add(raw);
    const key = normalizeAssetTagKey(t);
    if (key) tags.add(key);
  }
  return {
    OR: [
      ...(tags.size ? [{ asset_tag: { in: [...tags] } }] : []),
      ...TAG_WHITESPACE.map((ch) => ({ asset_tag: { contains: ch } })),
      marked,
    ],
  };
}

/**
 * Snímek DB pro plán: položky s inventárním číslem nebo se značkou importu (s otevřeným
 * přiřazením), místnosti, aktivní skupiny, řada a nejvyšší číslo řady (i z fondu QR).
 *
 * - `assetTags` zúží položky na čísla dávky (+ všechny se značkou importu a s mezerou v čísle).
 *   Kontrolní součty (`computeBaselineTotals`) potřebují celý snímek — náhled ho nezužuje.
 * - `options.series` = řada už zamčená volajícím (`lockAssetTagSeries`) uvnitř zápisové
 *   transakce; jinak se jen přečte (`readAssetTagSeries`).
 */
export async function loadBaselineContext(
  db: PrismaTransactionClient,
  assetTags?: string[],
  options?: { series: AssetTagSeries | null }
): Promise<BaselineDbContext> {
  const rows = await db.equipment_items.findMany({ where: itemsWhere(assetTags), select: ITEM_SELECT });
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
