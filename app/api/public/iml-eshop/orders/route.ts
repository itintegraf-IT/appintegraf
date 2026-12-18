import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createPortalOrder } from "@/lib/iml/portal-create-order";
import {
  denyIfStaffPreview,
  requirePortalSession,
} from "@/lib/iml/portal-auth";
import { notifyImlEshopOrderCreated } from "@/lib/iml/portal-order-notify";
import { notifyPortalOrderConfirmation } from "@/lib/iml/portal-order-confirmation";
import {
  eshopPageWindow,
  parseEshopApiPerPage,
} from "@/lib/iml/eshop-pagination";
import { canPortalCancelOrder } from "@/lib/iml/portal-order-actions";

export const runtime = "nodejs";

function moneyNumber(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function GET(req: NextRequest) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const where = { customer_id: authz.session.customerId };
  const per = parseEshopApiPerPage(req.nextUrl.searchParams.get("per_page"));
  const pageRaw = parseInt(req.nextUrl.searchParams.get("page") || "1", 10);
  const total = await prisma.iml_orders.count({ where });
  const win = eshopPageWindow(total, per, pageRaw);

  const orders = await prisma.iml_orders.findMany({
    where,
    orderBy: [{ order_date: "desc" }, { id: "desc" }],
    skip: win.skip,
    take: win.take,
    select: {
      id: true,
      order_number: true,
      order_date: true,
      status: true,
      expected_ship_date: true,
      total: true,
      shipping_address_id: true,
      shipping_snapshot_label: true,
      shipping_snapshot_city: true,
      notes: true,
      custom_data: true,
      iml_order_items: {
        select: {
          id: true,
          quantity: true,
          unit_price: true,
          subtotal: true,
          iml_products: {
            select: {
              id: true,
              ig_code: true,
              ig_short_name: true,
              client_name: true,
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    orders: orders.map((o) => ({
      id: o.id,
      order_number: o.order_number,
      order_date: o.order_date,
      status: o.status,
      expected_ship_date: o.expected_ship_date,
      total: moneyNumber(o.total),
      shipping_address_id: o.shipping_address_id,
      can_cancel: canPortalCancelOrder(o.status),
      shipping_label: o.shipping_snapshot_label,
      shipping_city: o.shipping_snapshot_city,
      notes: o.notes,
      items_count: o.iml_order_items.length,
      items_qty: o.iml_order_items.reduce((s, it) => s + it.quantity, 0),
      items: o.iml_order_items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        unit_price: moneyNumber(it.unit_price),
        subtotal: moneyNumber(it.subtotal),
        product: it.iml_products,
      })),
    })),
    total,
    page: win.page,
    page_count: win.pageCount,
    per_page: win.perPage,
    page_size: orders.length,
    skip: win.skip,
  });
}

export async function POST(req: NextRequest) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }
  const denied = denyIfStaffPreview(authz.session);
  if (!denied.ok) {
    return NextResponse.json({ error: denied.error }, { status: denied.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    shipping_address_id?: number;
    notes?: string;
    items?: Array<{ product_id?: number; quantity?: number; unit_price?: number }>;
  };

  const items = Array.isArray(body.items)
    ? body.items.map((it) => ({
        product_id: Number(it.product_id),
        quantity: Number(it.quantity),
        unit_price:
          it.unit_price == null || Number.isNaN(Number(it.unit_price))
            ? null
            : Number(it.unit_price),
      }))
    : [];

  const result = await createPortalOrder({
    customerId: authz.session.customerId,
    portalUserId: authz.session.portalUserId,
    shippingAddressId: Number(body.shipping_address_id),
    notes: body.notes ?? null,
    items,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        field: result.field,
        product_id: result.product_id,
      },
      { status: result.status }
    );
  }

  void notifyImlEshopOrderCreated(result.id);
  void notifyPortalOrderConfirmation(result.id);

  return NextResponse.json({
    success: true,
    id: result.id,
    order_number: result.order_number,
  });
}
