import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";

/**
 * Historie cen etiket daného tvaru napříč zakázkami (A).
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "read"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const shapeId = parseInt(req.nextUrl.searchParams.get("shape_id") ?? "", 10);
  if (!Number.isFinite(shapeId) || shapeId <= 0) {
    return NextResponse.json({ error: "Chybí shape_id" }, { status: 400 });
  }

  const shape = await prisma.iml_shape_catalog.findUnique({
    where: { id: shapeId },
    select: {
      id: true,
      shape_code: true,
      shape_type: true,
      width_mm: true,
      height_mm: true,
    },
  });
  if (!shape) {
    return NextResponse.json({ error: "Tvar nenalezen" }, { status: 404 });
  }

  const items = await prisma.iml_order_items.findMany({
    where: {
      iml_products: { shape_id: shapeId },
      iml_orders: {
        document_kind: "zakazka",
        status: { notIn: ["zrušená", "archív"] },
      },
    },
    select: {
      quantity: true,
      unit_price: true,
      subtotal: true,
      order_id: true,
      iml_orders: {
        select: {
          id: true,
          order_number: true,
          job_number: true,
          order_date: true,
          status: true,
          iml_customers: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { order_id: "desc" },
    take: 5000,
  });

  type Agg = {
    order_id: number;
    order_number: string;
    job_number: string | null;
    order_date: Date;
    status: string;
    customer_name: string | null;
    total_qty: number;
    total_price: number;
  };

  const byOrder = new Map<number, Agg>();
  for (const it of items) {
    const o = it.iml_orders;
    if (!o) continue;
    let row = byOrder.get(o.id);
    if (!row) {
      row = {
        order_id: o.id,
        order_number: o.order_number,
        job_number: o.job_number,
        order_date: o.order_date,
        status: o.status,
        customer_name: o.iml_customers?.name ?? null,
        total_qty: 0,
        total_price: 0,
      };
      byOrder.set(o.id, row);
    }
    row.total_qty += it.quantity;
    const sub =
      it.subtotal != null
        ? Number(it.subtotal)
        : it.unit_price != null
          ? Number(it.unit_price) * it.quantity
          : 0;
    if (Number.isFinite(sub)) row.total_price += sub;
  }

  const rows = [...byOrder.values()]
    .sort((a, b) => b.order_date.getTime() - a.order_date.getTime())
    .map((r) => {
      const unit = r.total_qty > 0 ? r.total_price / r.total_qty : null;
      return {
        order_id: r.order_id,
        order_number: r.order_number,
        job_number: r.job_number,
        order_date: r.order_date,
        status: r.status,
        customer_name: r.customer_name,
        total_qty: r.total_qty,
        total_price: Math.round(r.total_price * 100) / 100,
        unit_price: unit != null ? Math.round(unit * 10000) / 10000 : null,
        price_per_1000:
          unit != null ? Math.round(unit * 1000 * 100) / 100 : null,
      };
    });

  return NextResponse.json({
    shape: {
      id: shape.id,
      shape_code: shape.shape_code,
      shape_type: shape.shape_type,
      width_mm: Number(shape.width_mm),
      height_mm: Number(shape.height_mm),
      label: `${shape.shape_code} (${Number(shape.width_mm)}×${Number(shape.height_mm)} mm)`,
    },
    rows,
  });
}
