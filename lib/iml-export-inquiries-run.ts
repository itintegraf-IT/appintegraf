import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  buildProductExportPrismaSelect,
  mapDbProductToExportRow,
} from "@/lib/iml-export-product-field-catalog";
import {
  ensureOrderExportStatusColumns,
  sanitizeOrderExportColumns,
  type OrderExportFilters,
  type OrderLineExportColumnKey,
  type OrderLineExportSourceRow,
} from "@/lib/iml-export-order-columns";
import {
  renderOrderExportWithOptionalZip,
  type LoadOrderLinesForExportOptions,
} from "@/lib/iml-export-orders-run";
import type { ProductExportAssetOptions } from "@/lib/iml-export-products-assets";
import { sanitizeFilenameSegment } from "@/lib/iml-product-pdf-filename";

const MAX_INQUIRIES = 2000;

export type InquiryExportFilters = OrderExportFilters & {
  inquiry_ids?: number[];
};

function parseIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw
        .map((x) => parseInt(String(x), 10))
        .filter((n) => !Number.isNaN(n) && n > 0)
    ),
  ].slice(0, 500);
}

export function sanitizeInquiryExportFilters(input: unknown): InquiryExportFilters {
  if (!input || typeof input !== "object") return {};
  const o = input as Record<string, unknown>;
  const filters: InquiryExportFilters = {};
  if (typeof o.search === "string" && o.search.trim()) filters.search = o.search.trim();
  if (o.customer_id != null && o.customer_id !== "") {
    const n = parseInt(String(o.customer_id), 10);
    if (!Number.isNaN(n)) filters.customer_id = n;
  }
  if (typeof o.status === "string" && o.status.trim()) filters.status = o.status.trim();
  if (typeof o.date_from === "string" && /^\d{4}-\d{2}-\d{2}/.test(o.date_from)) {
    filters.date_from = o.date_from.slice(0, 10);
  }
  if (typeof o.date_to === "string" && /^\d{4}-\d{2}-\d{2}/.test(o.date_to)) {
    filters.date_to = o.date_to.slice(0, 10);
  }
  const inquiryIds = parseIdList(o.inquiry_ids);
  if (inquiryIds.length) filters.inquiry_ids = inquiryIds;
  if (o.include_print === true || o.include_print === 1 || o.include_print === "1" || o.include_print === "true") {
    filters.include_print = true;
  }
  if (
    o.include_softproof === true ||
    o.include_softproof === 1 ||
    o.include_softproof === "1" ||
    o.include_softproof === "true"
  ) {
    filters.include_softproof = true;
  }
  return filters;
}

function preferredShippingAddressId(customData: unknown): number | null {
  if (!customData || typeof customData !== "object" || Array.isArray(customData)) return null;
  const raw = (customData as Record<string, unknown>).preferred_shipping_address_id;
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

type ShippingSnap = {
  shipping_snapshot_label: string | null;
  shipping_snapshot_recipient: string | null;
  shipping_snapshot_street: string | null;
  shipping_snapshot_city: string | null;
  shipping_snapshot_postal_code: string | null;
  shipping_snapshot_country: string | null;
};

const EMPTY_SHIPPING: ShippingSnap = {
  shipping_snapshot_label: null,
  shipping_snapshot_recipient: null,
  shipping_snapshot_street: null,
  shipping_snapshot_city: null,
  shipping_snapshot_postal_code: null,
  shipping_snapshot_country: null,
};

async function loadShippingSnaps(
  inquiries: Array<{ customer_id: number; custom_data: unknown }>
): Promise<Map<string, ShippingSnap>> {
  const keys: Array<{ customerId: number; addressId: number }> = [];
  for (const q of inquiries) {
    const addressId = preferredShippingAddressId(q.custom_data);
    if (addressId != null) keys.push({ customerId: q.customer_id, addressId });
  }
  const map = new Map<string, ShippingSnap>();
  if (keys.length === 0) return map;

  const addressIds = [...new Set(keys.map((k) => k.addressId))];
  const rows = await prisma.iml_customer_shipping_addresses.findMany({
    where: { id: { in: addressIds } },
    select: {
      id: true,
      customer_id: true,
      label: true,
      recipient: true,
      street: true,
      city: true,
      postal_code: true,
      country: true,
    },
  });
  for (const addr of rows) {
    map.set(`${addr.customer_id}:${addr.id}`, {
      shipping_snapshot_label: addr.label,
      shipping_snapshot_recipient: addr.recipient,
      shipping_snapshot_street: addr.street,
      shipping_snapshot_city: addr.city,
      shipping_snapshot_postal_code: addr.postal_code,
      shipping_snapshot_country: addr.country,
    });
  }
  return map;
}

function shippingForInquiry(
  customerId: number,
  customData: unknown,
  snaps: Map<string, ShippingSnap>
): ShippingSnap {
  const addressId = preferredShippingAddressId(customData);
  if (addressId == null) return EMPTY_SHIPPING;
  return snaps.get(`${customerId}:${addressId}`) ?? EMPTY_SHIPPING;
}

function inquiryTotal(items: Array<{ subtotal: unknown }>): number | null {
  let sum = 0;
  let any = false;
  for (const it of items) {
    if (it.subtotal == null) continue;
    const n = Number(it.subtotal);
    if (!Number.isFinite(n)) continue;
    sum += n;
    any = true;
  }
  return any ? sum : null;
}

/** Basename: zákazník_číslo poptávky (1 poptávka), jinak datovaný fallback. */
export function buildInquiryExportBasename(rows: OrderLineExportSourceRow[]): string {
  const stamp = new Date().toISOString().slice(0, 10);
  const fallback = `iml-poptavky-${stamp}`;

  const byId = new Map<number, OrderLineExportSourceRow>();
  for (const row of rows) {
    if (!byId.has(row.order_id)) byId.set(row.order_id, row);
  }
  if (byId.size !== 1) return fallback;

  const inquiry = [...byId.values()][0]!;
  const parts = [
    sanitizeFilenameSegment(inquiry.customer_name ?? ""),
    sanitizeFilenameSegment(inquiry.order_number ?? ""),
  ].filter(Boolean);

  if (parts.length === 0) return fallback;
  return parts.join("_").slice(0, 150);
}

export async function loadInquiryLinesForExport(
  filtersInput: unknown,
  columnsInput: unknown,
  loadOpts?: LoadOrderLinesForExportOptions
): Promise<{
  rows: OrderLineExportSourceRow[];
  columns: Array<{ key: OrderLineExportColumnKey; header?: string }>;
  filters: InquiryExportFilters;
}> {
  const columns = ensureOrderExportStatusColumns(sanitizeOrderExportColumns(columnsInput));
  const filters = sanitizeInquiryExportFilters(filtersInput);
  const withAssets = loadOpts?.withAssets === true;

  const where: Prisma.iml_inquiriesWhereInput = {};
  if (filters.inquiry_ids?.length) {
    where.id = { in: filters.inquiry_ids };
  }
  if (filters.customer_id != null) where.customer_id = filters.customer_id;
  if (filters.status) where.status = filters.status;
  if (filters.search) {
    where.OR = [
      { inquiry_number: { contains: filters.search } },
      { notes: { contains: filters.search } },
    ];
  }
  if (filters.date_from || filters.date_to) {
    where.inquiry_date = {};
    if (filters.date_from) {
      where.inquiry_date.gte = new Date(`${filters.date_from}T00:00:00`);
    }
    if (filters.date_to) {
      where.inquiry_date.lte = new Date(`${filters.date_to}T23:59:59`);
    }
  }

  const productSelect = buildProductExportPrismaSelect(columns, {
    withAssets,
  }) as Prisma.iml_productsSelect;

  const inquiries = await prisma.iml_inquiries.findMany({
    where,
    orderBy: { inquiry_date: "desc" },
    take: MAX_INQUIRIES,
    include: {
      iml_customers: { select: { name: true } },
      iml_inquiry_items: {
        orderBy: { id: "asc" },
        include: {
          iml_products: { select: productSelect },
        },
      },
    },
  });

  const snaps = await loadShippingSnaps(inquiries);
  const rows: OrderLineExportSourceRow[] = [];

  for (const inquiry of inquiries) {
    const shipping = shippingForInquiry(inquiry.customer_id, inquiry.custom_data, snaps);
    const header = {
      order_id: inquiry.id,
      order_number: inquiry.inquiry_number,
      job_number: null as string | null,
      customer_name: inquiry.iml_customers?.name ?? "",
      order_date: inquiry.inquiry_date,
      expected_ship_date: null as Date | null,
      status: inquiry.status,
      total: inquiryTotal(inquiry.iml_inquiry_items),
      notes: inquiry.notes,
      ...shipping,
      order_created_at: inquiry.created_at,
    };

    const items = inquiry.iml_inquiry_items;
    if (items.length === 0) {
      rows.push({
        ...header,
        line_id: 0,
        quantity: 0,
        unit_price: null,
        subtotal: null,
        product_id: null,
        product_data: null,
      });
      continue;
    }

    for (const item of items) {
      const p = item.iml_products as Record<string, unknown> | null;
      const productData = mapDbProductToExportRow(p);
      rows.push({
        ...header,
        line_id: item.id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
        product_id: productData?.id ?? null,
        product_data: productData,
        ...(withAssets && productData?.image_data ? { image_data: productData.image_data } : {}),
      });
    }
  }

  return { rows, columns, filters };
}

export async function renderInquiryExportWithOptionalZip(
  format: "csv" | "xml",
  rows: OrderLineExportSourceRow[],
  columns: Array<{ key: OrderLineExportColumnKey; header?: string }>,
  assetOpts: ProductExportAssetOptions
) {
  const result = await renderOrderExportWithOptionalZip(format, rows, columns, assetOpts);
  const basename = buildInquiryExportBasename(rows);
  if (result.kind === "zip") {
    return { ...result, filename: `${basename}.zip` };
  }
  const ext = format === "xml" ? "xml" : "csv";
  return { ...result, filename: `${basename}.${ext}` };
}
