import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createPortalInquiry } from "@/lib/iml/portal-create-inquiry";
import {
  denyIfStaffPreview,
  requirePortalSession,
} from "@/lib/iml/portal-auth";
import { notifyImlEshopInquiryCreated } from "@/lib/iml/portal-inquiry-notify";
import { notifyPortalInquiryConfirmation } from "@/lib/iml/portal-inquiry-confirmation";
import {
  eshopPageWindow,
  parseEshopApiPerPage,
} from "@/lib/iml/eshop-pagination";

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
  const total = await prisma.iml_inquiries.count({ where });
  const win = eshopPageWindow(total, per, pageRaw);

  const inquiries = await prisma.iml_inquiries.findMany({
    where,
    orderBy: [{ inquiry_date: "desc" }, { id: "desc" }],
    skip: win.skip,
    take: win.take,
    select: {
      id: true,
      inquiry_number: true,
      inquiry_date: true,
      status: true,
      notes: true,
      converted_order_id: true,
      custom_data: true,
      iml_inquiry_items: {
        select: {
          id: true,
          quantity: true,
          unit_price: true,
          subtotal: true,
        },
      },
    },
  });

  return NextResponse.json({
    inquiries: inquiries.map((q) => {
      const totals = q.iml_inquiry_items.map((it) => moneyNumber(it.subtotal));
      const allPriced = totals.length > 0 && totals.every((t) => t != null);
      const totalSum = allPriced
        ? totals.reduce<number>((s, t) => s + (t as number), 0)
        : null;
      return {
        id: q.id,
        inquiry_number: q.inquiry_number,
        inquiry_date: q.inquiry_date,
        status: q.status,
        notes: q.notes,
        converted_order_id: q.converted_order_id,
        total: totalSum,
        items_count: q.iml_inquiry_items.length,
        items_qty: q.iml_inquiry_items.reduce((s, it) => s + it.quantity, 0),
      };
    }),
    total,
    page: win.page,
    page_count: win.pageCount,
    per_page: win.perPage,
    page_size: inquiries.length,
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

  const result = await createPortalInquiry({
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

  void notifyImlEshopInquiryCreated(result.id);
  void notifyPortalInquiryConfirmation(result.id);

  return NextResponse.json({
    success: true,
    id: result.id,
    inquiry_number: result.inquiry_number,
  });
}
