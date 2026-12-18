import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { resolveCatalogCustomerId } from "@/lib/iml-customer-catalog";
import { resolveProductPdfBuffer } from "@/lib/iml-product-archive";
import { pdfBufferToJpegResult } from "@/lib/iml-product-preview-pdf-server";
import { requirePortalSession } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

const DOWNLOAD_MAX_SIDE = 2400;
const DOWNLOAD_JPEG_QUALITY = 0.9;
const DOWNLOAD_MAX_SCALE = 8;

function getImageContentType(buf: Buffer): string {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "image/gif";
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[8] === 0x57) {
    return "image/webp";
  }
  return "image/jpeg";
}

function safeFilenamePart(raw: string | null | undefined, fallback: string): string {
  const s = (raw || "").trim().replace(/[^\w.\-]+/g, "_");
  return s || fallback;
}

function imageDataResponse(
  imageData: Buffer | Uint8Array,
  baseName: string
): NextResponse {
  const body = Buffer.isBuffer(imageData) ? imageData : Buffer.from(imageData);
  const contentType = getImageContentType(body);
  const ext =
    contentType === "image/png"
      ? "png"
      : contentType === "image/webp"
        ? "webp"
        : contentType === "image/gif"
          ? "gif"
          : "jpg";
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${baseName}-nahled.${ext}"`,
      "Cache-Control": "private, no-store",
    },
  });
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

  const catalogCustomerId = await resolveCatalogCustomerId(authz.session.customerId);
  const product = await prisma.iml_products.findFirst({
    where: {
      id,
      customer_id: catalogCustomerId,
      archived_at: null,
      item_status: "aktivní",
    },
    select: { id: true, ig_code: true, image_data: true },
  });

  if (!product) {
    return NextResponse.json({ error: "Produkt nenalezen" }, { status: 404 });
  }

  const baseName = safeFilenamePart(product.ig_code, `produkt-${product.id}`);
  const hasImage =
    product.image_data != null && product.image_data.length > 0;

  const pdf = await resolveProductPdfBuffer(product.id, { touchAccess: false });
  if (pdf?.buffer?.length) {
    const jpeg = await pdfBufferToJpegResult(pdf.buffer, {
      maxSide: DOWNLOAD_MAX_SIDE,
      jpegQuality: DOWNLOAD_JPEG_QUALITY,
      maxScale: DOWNLOAD_MAX_SCALE,
    });
    if (jpeg.ok) {
      return new NextResponse(new Uint8Array(jpeg.buffer), {
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Disposition": `attachment; filename="${baseName}-nahled.jpg"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    console.warn(
      "[iml-eshop] PDF→JPEG selhalo, fallback na image_data:",
      jpeg.reason
    );
    if (hasImage) {
      return imageDataResponse(product.image_data!, baseName);
    }
    return NextResponse.json(
      { error: jpeg.reason || "Nepodařilo se vygenerovat náhled" },
      { status: 502 }
    );
  }

  if (hasImage) {
    return imageDataResponse(product.image_data!, baseName);
  }

  return NextResponse.json({ error: "Náhled není k dispozici" }, { status: 404 });
}
