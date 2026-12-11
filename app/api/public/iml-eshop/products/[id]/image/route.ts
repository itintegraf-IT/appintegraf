import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { resolveCatalogCustomerId } from "@/lib/iml-customer-catalog";
import { requirePortalSession } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

function getImageContentType(buf: Buffer): string {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "image/gif";
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[8] === 0x57) {
    return "image/webp";
  }
  return "image/jpeg";
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return new NextResponse("Neautorizováno", { status: 401 });
  }

  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id)) {
    return new NextResponse("Neplatné ID", { status: 400 });
  }

  const catalogCustomerId = await resolveCatalogCustomerId(authz.session.customerId);
  const product = await prisma.iml_products.findFirst({
    where: {
      id,
      customer_id: catalogCustomerId,
      archived_at: null,
      item_status: "aktivní",
    },
    select: { image_data: true },
  });

  if (!product?.image_data || product.image_data.length === 0) {
    return new NextResponse("Obrázek nenalezen", { status: 404 });
  }

  const body = Buffer.isBuffer(product.image_data)
    ? product.image_data
    : Buffer.from(product.image_data);

  return new NextResponse(body, {
    headers: {
      "Content-Type": getImageContentType(body),
      "Cache-Control": "private, max-age=300",
    },
  });
}
