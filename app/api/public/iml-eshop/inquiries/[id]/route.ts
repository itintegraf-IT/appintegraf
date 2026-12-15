import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePortalSession } from "@/lib/iml/portal-auth";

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

  const inquiry = await prisma.iml_inquiries.findFirst({
    where: { id, customer_id: authz.session.customerId },
    select: {
      id: true,
      inquiry_number: true,
      inquiry_date: true,
      status: true,
      notes: true,
      converted_order_id: true,
      custom_data: true,
      iml_inquiry_items: {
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
      iml_orders: {
        select: { id: true, order_number: true },
      },
    },
  });

  if (!inquiry) {
    return NextResponse.json({ error: "Poptávka nenalezena" }, { status: 404 });
  }

  const custom =
    inquiry.custom_data && typeof inquiry.custom_data === "object"
      ? (inquiry.custom_data as Record<string, unknown>)
      : {};
  const preferredShippingId = Number(custom.preferred_shipping_address_id);

  let shippingLabel: string | null = null;
  if (Number.isFinite(preferredShippingId) && preferredShippingId > 0) {
    const addr = await prisma.iml_customer_shipping_addresses.findFirst({
      where: {
        id: preferredShippingId,
        customer_id: authz.session.customerId,
      },
      select: {
        label: true,
        recipient: true,
        street: true,
        city: true,
        postal_code: true,
        country: true,
      },
    });
    if (addr) {
      shippingLabel = [
        addr.label,
        addr.recipient,
        addr.street,
        [addr.postal_code, addr.city].filter(Boolean).join(" "),
        addr.country,
      ]
        .filter(Boolean)
        .join(" · ");
    }
  }

  const totals = inquiry.iml_inquiry_items.map((it) => moneyNumber(it.subtotal));
  const allPriced = totals.length > 0 && totals.every((t) => t != null);
  const totalSum = allPriced
    ? totals.reduce<number>((s, t) => s + (t as number), 0)
    : null;

  return NextResponse.json({
    inquiry: {
      id: inquiry.id,
      inquiry_number: inquiry.inquiry_number,
      inquiry_date: inquiry.inquiry_date,
      status: inquiry.status,
      notes: inquiry.notes,
      converted_order_id: inquiry.converted_order_id,
      converted_order_number: inquiry.iml_orders?.order_number ?? null,
      total: totalSum,
      shipping_label: shippingLabel,
      items: inquiry.iml_inquiry_items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        unit_price: moneyNumber(it.unit_price),
        subtotal: moneyNumber(it.subtotal),
        product: it.iml_products,
      })),
    },
  });
}
