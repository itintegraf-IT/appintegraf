/**
 * Search + řazení seznamu IML objednávek (API + UI).
 */

import type { Prisma } from "@prisma/client";

export type OrderListSortDir = "asc" | "desc";

export const ORDER_LIST_SORT_KEYS = [
  "order_number",
  "job_number",
  "customer",
  "order_date",
  "expected_ship_date",
  "status",
  "total",
] as const;

export type OrderListSortKey = (typeof ORDER_LIST_SORT_KEYS)[number];

const SORT_FIELD_MAP: Record<
  OrderListSortKey,
  Prisma.iml_ordersOrderByWithRelationInput[]
> = {
  order_number: [{ order_number: "asc" }],
  job_number: [{ job_number: "asc" }],
  customer: [{ iml_customers: { name: "asc" } }],
  order_date: [{ order_date: "asc" }],
  expected_ship_date: [{ expected_ship_date: "asc" }],
  status: [{ status: "asc" }],
  total: [{ total: "asc" }],
};

export function isOrderListSortKey(value: string): value is OrderListSortKey {
  return (ORDER_LIST_SORT_KEYS as readonly string[]).includes(value);
}

function applyDir(
  clauses: Prisma.iml_ordersOrderByWithRelationInput[],
  dir: OrderListSortDir
): Prisma.iml_ordersOrderByWithRelationInput[] {
  return clauses.map((clause) => {
    const out: Prisma.iml_ordersOrderByWithRelationInput = {};
    for (const [key, value] of Object.entries(clause)) {
      if (value && typeof value === "object" && !Array.isArray(value) && "name" in value) {
        (out as Record<string, unknown>)[key] = { name: dir };
      } else {
        (out as Record<string, unknown>)[key] = dir;
      }
    }
    return out;
  });
}

/** Default: nejnovější přijetí. */
export function buildOrderListOrderBy(
  sortParam: string | null | undefined,
  dirParam?: string | null
): Prisma.iml_ordersOrderByWithRelationInput[] {
  const sortKey = String(sortParam ?? "").trim();
  if (!sortKey || !isOrderListSortKey(sortKey)) {
    return [{ order_date: "desc" }, { id: "desc" }];
  }

  const dir: OrderListSortDir =
    dirParam === "asc" ? "asc" : dirParam === "desc" ? "desc" : "asc";
  const ordered = applyDir(SORT_FIELD_MAP[sortKey], dir);
  if (!ordered.some((o) => "id" in o)) {
    ordered.push({ id: "desc" });
  }
  return ordered;
}

/**
 * Filtr seznamu: zákazník, stav, typ N/A, archív, fulltext.
 * Default (archive !== "1" a status !== archív): bez archivovaných.
 */
export function buildOrderListWhere(params: {
  customerId?: string | null;
  status?: string | null;
  search?: string | null;
  documentKind?: string | null;
  archive?: string | null;
}): Prisma.iml_ordersWhereInput {
  const where: Prisma.iml_ordersWhereInput = {};

  const customerRaw = String(params.customerId ?? "").trim();
  if (customerRaw) {
    const id = parseInt(customerRaw, 10);
    if (!Number.isNaN(id)) where.customer_id = id;
  }

  const status = String(params.status ?? "").trim();
  if (status) {
    where.status = status;
  } else {
    const archive = String(params.archive ?? "").trim();
    if (archive === "1" || archive === "only") {
      where.status = "archív";
    } else {
      where.status = { not: "archív" };
    }
  }

  const kind = String(params.documentKind ?? "").trim();
  if (kind === "nabidka" || kind === "zakazka") {
    where.document_kind = kind;
  }

  const q = String(params.search ?? "").trim();
  if (q) {
    where.OR = [
      { order_number: { contains: q } },
      { job_number: { contains: q } },
      { iml_customers: { name: { contains: q } } },
    ];
  }

  return where;
}
