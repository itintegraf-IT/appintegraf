import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePortalSession } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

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
      ...order,
      items: order.iml_order_items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        product: it.iml_products,
      })),
      iml_order_items: undefined,
    },
  });
}
