import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveCatalogCustomerId } from "@/lib/iml-customer-catalog";
import { requirePortalSession } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

const PAGE_SIZES = new Set([25, 50, 100]);
/** Bezpečný strop pro „vše“. */
const ALL_MAX = 5000;

function parsePerPage(raw: string | null): { mode: "all" } | { mode: "page"; size: number } {
  if (raw === "all" || raw === "0") return { mode: "all" };
  const n = parseInt(String(raw ?? "25"), 10);
  if (PAGE_SIZES.has(n)) return { mode: "page", size: n };
  return { mode: "page", size: 25 };
}

export async function GET(req: NextRequest) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const catalogCustomerId = await resolveCatalogCustomerId(authz.session.customerId);
  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const per = parsePerPage(req.nextUrl.searchParams.get("per_page"));
  const pageRaw = parseInt(req.nextUrl.searchParams.get("page") || "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const where: Prisma.iml_productsWhereInput = {
    customer_id: catalogCustomerId,
    archived_at: null,
    item_status: "aktivní",
  };
  if (q) {
    where.OR = [
      { ig_code: { contains: q } },
      { ig_short_name: { contains: q } },
      { client_code: { contains: q } },
      { client_name: { contains: q } },
      { sku: { contains: q } },
    ];
  }

  const total = await prisma.iml_products.count({ where });

  const take = per.mode === "all" ? ALL_MAX : per.size;
  const pageCount =
    per.mode === "all" ? 1 : Math.max(1, Math.ceil(total / per.size));
  const safePage = per.mode === "all" ? 1 : Math.min(page, pageCount);
  const safeSkip = per.mode === "all" ? 0 : (safePage - 1) * per.size;

  const products = await prisma.iml_products.findMany({
    where,
    orderBy: [{ ig_code: "asc" }, { id: "asc" }],
    skip: safeSkip,
    take,
    select: {
      id: true,
      ig_code: true,
      ig_short_name: true,
      client_code: true,
      client_name: true,
      sku: true,
      product_format: true,
      label_shape_code: true,
      item_status: true,
    },
  });

  const ids = products.map((p) => p.id);
  let flagsById = new Map<number, boolean>();
  if (ids.length > 0) {
    const rows = await prisma.$queryRaw<Array<{ id: number; has_image: number }>>`
      SELECT p.id,
             CASE WHEN p.image_data IS NOT NULL AND OCTET_LENGTH(p.image_data) > 0 THEN 1 ELSE 0 END AS has_image
      FROM iml_products p
      WHERE p.id IN (${Prisma.join(ids)})
    `;
    flagsById = new Map(rows.map((r) => [Number(r.id), Number(r.has_image) === 1]));
  }

  return NextResponse.json({
    products: products.map((p) => ({
      ...p,
      has_image: flagsById.get(p.id) === true,
      image_url: flagsById.get(p.id)
        ? `/api/public/iml-eshop/products/${p.id}/image`
        : null,
    })),
    total,
    page: safePage,
    page_count: pageCount,
    per_page: per.mode === "all" ? "all" : per.size,
    page_size: products.length,
    skip: safeSkip,
  });
}
