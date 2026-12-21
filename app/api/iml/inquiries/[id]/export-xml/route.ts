import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { buildImlOrderXml, type ImlOrderXmlPayload } from "@/lib/iml-xml";

function preferredShippingAddressId(customData: unknown): number | null {
  if (!customData || typeof customData !== "object" || Array.isArray(customData)) return null;
  const raw = (customData as Record<string, unknown>).preferred_shipping_address_id;
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }

  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "read"))) {
    return NextResponse.json({ error: "Nemáte oprávnění k modulu IML" }, { status: 403 });
  }

  const id = parseInt((await params).id, 10);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const inquiry = await prisma.iml_inquiries.findUnique({
    where: { id },
    include: {
      iml_customers: { select: { name: true, email: true, phone: true } },
      iml_inquiry_items: {
        include: {
          iml_products: {
            select: {
              ig_code: true,
              ig_short_name: true,
              client_name: true,
              item_status: true,
              approval_status: true,
            },
          },
        },
      },
    },
  });

  if (!inquiry) {
    return NextResponse.json({ error: "Poptávka nenalezena" }, { status: 404 });
  }

  let shipping = {
    shipping_snapshot_label: null as string | null,
    shipping_snapshot_recipient: null as string | null,
    shipping_snapshot_street: null as string | null,
    shipping_snapshot_city: null as string | null,
    shipping_snapshot_postal_code: null as string | null,
    shipping_snapshot_country: null as string | null,
  };
  const addressId = preferredShippingAddressId(inquiry.custom_data);
  if (addressId != null) {
    const addr = await prisma.iml_customer_shipping_addresses.findFirst({
      where: { id: addressId, customer_id: inquiry.customer_id },
    });
    if (addr) {
      shipping = {
        shipping_snapshot_label: addr.label,
        shipping_snapshot_recipient: addr.recipient,
        shipping_snapshot_street: addr.street,
        shipping_snapshot_city: addr.city,
        shipping_snapshot_postal_code: addr.postal_code,
        shipping_snapshot_country: addr.country,
      };
    }
  }

  const payload: ImlOrderXmlPayload = {
    order_number: inquiry.inquiry_number,
    order_date: inquiry.inquiry_date,
    status: inquiry.status,
    notes: inquiry.notes,
    iml_customers: inquiry.iml_customers,
    ...shipping,
    iml_order_items: inquiry.iml_inquiry_items.map((it) => ({
      quantity: it.quantity,
      unit_price: it.unit_price,
      subtotal: it.subtotal,
      iml_products: it.iml_products,
    })),
  };

  const xml = buildImlOrderXml(payload);
  const safeName = inquiry.inquiry_number.replace(/[^\w.-]+/g, "_");

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="iml-inquiry-${safeName}.xml"`,
    },
  });
}
