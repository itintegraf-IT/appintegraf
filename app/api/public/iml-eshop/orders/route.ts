import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createPortalOrder } from "@/lib/iml/portal-create-order";
import { requirePortalSession } from "@/lib/iml/portal-auth";
import { notifyImlEshopOrderCreated } from "@/lib/iml/portal-order-notify";

export const runtime = "nodejs";

export async function GET() {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const orders = await prisma.iml_orders.findMany({
    where: { customer_id: authz.session.customerId },
    orderBy: [{ order_date: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true,
      order_number: true,
      order_date: true,
      status: true,
      expected_ship_date: true,
      shipping_snapshot_label: true,
      shipping_snapshot_city: true,
      notes: true,
      custom_data: true,
      iml_order_items: {
        select: {
          id: true,
          quantity: true,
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
      shipping_label: o.shipping_snapshot_label,
      shipping_city: o.shipping_snapshot_city,
      notes: o.notes,
      items_count: o.iml_order_items.length,
      items_qty: o.iml_order_items.reduce((s, it) => s + it.quantity, 0),
      items: o.iml_order_items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        product: it.iml_products,
      })),
    })),
  });
}

export async function POST(req: NextRequest) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    shipping_address_id?: number;
    notes?: string;
    items?: Array<{ product_id?: number; quantity?: number }>;
  };

  const items = Array.isArray(body.items)
    ? body.items.map((it) => ({
        product_id: Number(it.product_id),
        quantity: Number(it.quantity),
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

  return NextResponse.json({
    success: true,
    id: result.id,
    order_number: result.order_number,
  });
}
