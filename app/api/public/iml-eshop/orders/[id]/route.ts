import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePortalSession } from "@/lib/iml/portal-auth";
import { canPortalCancelOrder } from "@/lib/iml/portal-order-actions";

export const runtime = "nodejs";

function moneyNumber(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const order = await prisma.iml_orders.findFirst({
    where: { id, customer_id: authz.session.customerId },
    select: {
      id: true,
      order_number: true,
      order_date: true,
      status: true,
      expected_ship_date: true,
      notes: true,
      total: true,
      shipping_address_id: true,
      shipping_snapshot_label: true,
      shipping_snapshot_recipient: true,
      shipping_snapshot_street: true,
      shipping_snapshot_city: true,
      shipping_snapshot_postal_code: true,
      shipping_snapshot_country: true,
      iml_order_items: {
        orderBy: { id: "asc" },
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
              client_code: true,
              client_name: true,
              product_format: true,
            },
          },
        },
      },
    },
  });

  if (!order) {
    return NextResponse.json({ error: "Objednávka nenalezena" }, { status: 404 });
  }

  return NextResponse.json({
    order: {
      id: order.id,
      order_number: order.order_number,
      order_date: order.order_date,
      status: order.status,
      expected_ship_date: order.expected_ship_date,
      notes: order.notes,
      total: moneyNumber(order.total),
      shipping_address_id: order.shipping_address_id,
      can_cancel: canPortalCancelOrder(order.status),
      shipping_snapshot_label: order.shipping_snapshot_label,
      shipping_snapshot_recipient: order.shipping_snapshot_recipient,
      shipping_snapshot_street: order.shipping_snapshot_street,
      shipping_snapshot_city: order.shipping_snapshot_city,
      shipping_snapshot_postal_code: order.shipping_snapshot_postal_code,
      shipping_snapshot_country: order.shipping_snapshot_country,
      items: order.iml_order_items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        unit_price: moneyNumber(it.unit_price),
        subtotal: moneyNumber(it.subtotal),
        product: it.iml_products,
      })),
    },
  });
}
