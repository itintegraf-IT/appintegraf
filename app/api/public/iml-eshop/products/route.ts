import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveCatalogCustomerId } from "@/lib/iml-customer-catalog";
import { requirePortalSession } from "@/lib/iml/portal-auth";
import {
  eshopPageWindow,
  parseEshopApiPerPage,
} from "@/lib/iml/eshop-pagination";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const catalogCustomerId = await resolveCatalogCustomerId(authz.session.customerId);
  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const per = parseEshopApiPerPage(req.nextUrl.searchParams.get("per_page"));
  const pageRaw = parseInt(req.nextUrl.searchParams.get("page") || "1", 10);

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
  const win = eshopPageWindow(total, per, pageRaw);

  const products = await prisma.iml_products.findMany({
    where,
    orderBy: [{ ig_code: "asc" }, { id: "asc" }],
    skip: win.skip,
    take: win.take,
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
  let flagsById = new Map<
    number,
    { has_image: boolean; has_preview_download: boolean }
  >();
  if (ids.length > 0) {
    const rows = await prisma.$queryRaw<
      Array<{ id: number; has_image: number; has_preview_download: number }>
    >`
      SELECT p.id,
             CASE WHEN p.image_data IS NOT NULL AND OCTET_LENGTH(p.image_data) > 0 THEN 1 ELSE 0 END AS has_image,
             CASE
               WHEN (p.image_data IS NOT NULL AND OCTET_LENGTH(p.image_data) > 0)
                 OR (p.pdf_data IS NOT NULL AND OCTET_LENGTH(p.pdf_data) > 0)
                 OR (p.pdf_archive_path IS NOT NULL AND p.pdf_archive_path <> '')
                 OR EXISTS (
                   SELECT 1 FROM iml_product_files f
                   WHERE f.product_id = p.id
                     AND (
                       (f.pdf_data IS NOT NULL AND OCTET_LENGTH(f.pdf_data) > 0)
                       OR (f.archive_path IS NOT NULL AND f.archive_path <> '')
                     )
                 )
               THEN 1 ELSE 0
             END AS has_preview_download
      FROM iml_products p
      WHERE p.id IN (${Prisma.join(ids)})
    `;
    flagsById = new Map(
      rows.map((r) => [
        Number(r.id),
        {
          has_image: Number(r.has_image) === 1,
          has_preview_download: Number(r.has_preview_download) === 1,
        },
      ])
    );
  }

  return NextResponse.json({
    products: products.map((p) => {
      const flags = flagsById.get(p.id);
      return {
        ...p,
        has_image: flags?.has_image === true,
        has_preview_download: flags?.has_preview_download === true,
        image_url: flags?.has_image
          ? `/api/public/iml-eshop/products/${p.id}/image`
          : null,
      };
    }),
    total,
    page: win.page,
    page_count: win.pageCount,
    per_page: win.perPage,
    page_size: products.length,
    skip: win.skip,
  });
}
