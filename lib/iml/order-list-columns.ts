/**
 * Metadata sloupců seznamu IML objednávek (bez JSX).
 */

export const ORDER_LIST_COLUMNS_STORAGE_KEY = "iml-orders-list-visible-columns";
export const ORDER_LIST_COLUMNS_PREF_KEY = "iml_orders_columns" as const;
export const ORDER_LIST_COLUMNS_PREF_VERSION = 1 as const;

export type OrderListColumnId =
  | "preview"
  | "order_number"
  | "job_number"
  | "customer"
  | "order_date"
  | "expected_ship_date"
  | "status"
  | "document_kind"
  | "created_by"
  | "qty"
  | "product"
  | "pantone"
  | "total"
  | "actions";

export type OrderListColumnGroup = "zaklad" | "detail" | "ostatni";

export type OrderListColumnMeta = {
  id: OrderListColumnId;
  label: string;
  group: OrderListColumnGroup;
  defaultVisible: boolean;
  locked?: boolean;
  align?: "left" | "right";
};

export type OrderListColumnPrefs = {
  version: typeof ORDER_LIST_COLUMNS_PREF_VERSION;
  visibleColumnIds: OrderListColumnId[];
};

export const ORDER_LIST_COLUMN_GROUPS: Array<{
  id: OrderListColumnGroup;
  label: string;
}> = [
  { id: "zaklad", label: "Základ" },
  { id: "detail", label: "Detail" },
  { id: "ostatni", label: "Ostatní" },
];

export const ORDER_LIST_COLUMNS: OrderListColumnMeta[] = [
  { id: "preview", label: "Náhled", group: "zaklad", defaultVisible: true },
  {
    id: "order_number",
    label: "Číslo",
    group: "zaklad",
    defaultVisible: true,
    locked: true,
  },
  { id: "job_number", label: "Zakázka", group: "zaklad", defaultVisible: true },
  { id: "customer", label: "Zákazník", group: "zaklad", defaultVisible: true },
  { id: "order_date", label: "Přijato", group: "zaklad", defaultVisible: true },
  {
    id: "expected_ship_date",
    label: "Expedice",
    group: "zaklad",
    defaultVisible: true,
  },
  { id: "status", label: "Stav", group: "zaklad", defaultVisible: true },
  { id: "document_kind", label: "Typ", group: "detail", defaultVisible: true },
  { id: "created_by", label: "Založil", group: "detail", defaultVisible: true },
  {
    id: "qty",
    label: "Ks",
    group: "detail",
    defaultVisible: true,
    align: "right",
  },
  {
    id: "product",
    label: "Produkt / formát",
    group: "detail",
    defaultVisible: true,
  },
  { id: "pantone", label: "Pantone", group: "detail", defaultVisible: true },
  {
    id: "total",
    label: "Celkem",
    group: "detail",
    defaultVisible: true,
    align: "right",
  },
  {
    id: "actions",
    label: "Akce",
    group: "ostatni",
    defaultVisible: true,
    locked: true,
    align: "right",
  },
];

const COLUMN_IDS = new Set<string>(ORDER_LIST_COLUMNS.map((c) => c.id));

export const LOCKED_ORDER_LIST_COLUMN_IDS: OrderListColumnId[] = ORDER_LIST_COLUMNS.filter(
  (c) => c.locked
).map((c) => c.id);

export const DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS: OrderListColumnId[] =
  ORDER_LIST_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.id);

export function isKnownOrderListColumnId(id: string): id is OrderListColumnId {
  return COLUMN_IDS.has(id);
}

export function getOrderListColumnMeta(
  id: OrderListColumnId
): OrderListColumnMeta | undefined {
  return ORDER_LIST_COLUMNS.find((c) => c.id === id);
}

export function resolveVisibleOrderListColumnIds(
  storedIds: OrderListColumnId[] | null
): OrderListColumnId[] {
  const source =
    storedIds && storedIds.length > 0
      ? storedIds
      : DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS;
  const result: OrderListColumnId[] = [];
  const seen = new Set<OrderListColumnId>();

  for (const id of source) {
    if (isKnownOrderListColumnId(id) && !seen.has(id)) {
      result.push(id);
      seen.add(id);
    }
  }

  for (const id of LOCKED_ORDER_LIST_COLUMN_IDS) {
    if (seen.has(id)) continue;
    if (id === "actions") {
      result.push(id);
    } else if (id === "order_number") {
      const previewIdx = result.indexOf("preview");
      result.splice(previewIdx >= 0 ? previewIdx + 1 : 0, 0, id);
    } else {
      result.push(id);
    }
    seen.add(id);
  }

  return result;
}

export function parseStoredOrderListColumnPrefs(
  raw: string | null | undefined
): OrderListColumnId[] | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    let ids: unknown[] = [];
    if (Array.isArray(parsed)) {
      ids = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as { visibleColumnIds?: unknown };
      if (Array.isArray(obj.visibleColumnIds)) ids = obj.visibleColumnIds;
    }
    const filtered = ids.filter(
      (id): id is OrderListColumnId =>
        typeof id === "string" && isKnownOrderListColumnId(id)
    );
    return filtered.length > 0 ? resolveVisibleOrderListColumnIds(filtered) : null;
  } catch {
    return null;
  }
}

export function serializeOrderListColumnPrefs(ids: OrderListColumnId[]): string {
  const prefs: OrderListColumnPrefs = {
    version: ORDER_LIST_COLUMNS_PREF_VERSION,
    visibleColumnIds: resolveVisibleOrderListColumnIds(ids),
  };
  return JSON.stringify(prefs);
}
