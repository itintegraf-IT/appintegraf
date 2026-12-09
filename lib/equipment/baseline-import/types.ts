/**
 * Převzetí stavu majetku (vlna 1) — typy balíčku, plánu a kontrolních součtů.
 * Sdílí je parser (parse.ts), plánovač (plan.ts), součty (totals.ts) a zápis (apply.ts).
 */

import type { AssetTagSeries } from "@/lib/equipment/asset-number";

export const BASELINE_ACTIONS = ["doplnit", "umistit", "presunout", "kusy", "vyradit", "zalozit", "rozhodnout"] as const;
export type BaselineAction = (typeof BASELINE_ACTIONS)[number];

/** Jeden řádek balíčku (list `Převzetí`). Ceny jako "1234.50", data jako "yyyy-mm-dd". */
export type BaselineRow = {
  rowNumber: number;
  action: BaselineAction;
  /** Zdroj (povinný, unikátní v souboru) — klíč pro opakované spuštění. */
  source: string;
  assetTag: string | null;
  name: string | null;
  category: string | null;
  quantity: number | null;
  oldQuantity: number | null;
  unitPrice: string | null;
  purchaseDate: string | null;
  inServiceDate: string | null;
  costCenter: string | null;
  glAccount: string | null;
  roomCode: string | null;
  document: string | null;
  supplier: string | null;
  reason: string | null;
  date: string | null;
  note: string | null;
};

export type BaselineRowState = "apply" | "unchanged" | "conflict" | "decide";

export type BaselinePlanRow = BaselineRow & {
  state: BaselineRowState;
  itemId: number | null;
  changes: Record<string, { from: string | number | null; to: string | number | null }>;
  /** České důvody konfliktu. */
  conflicts: string[];
  roomId: number | null;
  moveKind: "place" | "move" | null;
  categoryId: number | null;
};

export type BaselineDbItem = {
  id: number;
  asset_tag: string | null;
  name: string;
  status: string | null;
  room_id: number | null;
  quantity: number;
  purchase_price: string | null;
  purchase_date: string | null;
  in_service_date: string | null;
  cost_center: string | null;
  gl_account: string | null;
  invoice_number: string | null;
  supplier: string | null;
  origin_note: string | null;
  disposed_at: string | null;
  /** Důvod a doklad vyřazení v DB; `vyradit` je doplní jen do prázdného (chybí = prázdné). */
  disposal_reason?: string | null;
  disposal_document?: string | null;
  hasOpenAssignment: boolean;
};

export type BaselineDbContext = {
  items: BaselineDbItem[];
  rooms: { id: number; code: string; name: string; is_active: boolean }[];
  categories: { id: number; name: string }[];
  series: AssetTagSeries | null;
  /**
   * Nejvyšší číslo řady v DB včetně fondu QR (`maxSeriesTagInDb`), jak ho posuzuje i
   * `POST /api/equipment`. Chybí = jen z `items`; plán vezme vyšší z obou.
   */
  maxSeriesTagInDb?: number | null;
};

export type BaselineTotals = {
  referenceCount: number;
  referenceValue: string;
  afterCount: number;
  afterValue: string;
  inventoryDifference: string;
  unpricedNew: number;
  outsidePackageCount: number;
  outsidePackageValue: string;
};

export type BaselinePlan = {
  rows: BaselinePlanRow[];
  counts: Record<BaselineAction, Record<BaselineRowState, number>>;
  totals: BaselineTotals;
};

/**
 * Výsledek čtení sešitu. Chyba celého souboru (nečitelný, chybí hlavička, příliš
 * mnoho řádků) je v `errors` s `rowNumber: 0` a `rows` je pak prázdné.
 */
export type BaselineSheetResult = { rows: BaselineRow[]; errors: { rowNumber: number; error: string }[] };
