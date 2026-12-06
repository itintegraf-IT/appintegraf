import path from "path";
import { unlink } from "fs/promises";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export const IML_PRODUCT_EMAIL_APPROVAL_MODULE = "iml_products";
export const IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE = "email_approval";
export const IML_PRODUCT_EMAIL_APPROVAL_MAX_BYTES = 20 * 1024 * 1024;

const EMAIL_EXTS = new Set([".msg", ".eml"]);

export const IML_PRODUCT_EMAIL_APPROVAL_UPLOAD_DIR = path.join(
  process.cwd(),
  "public",
  "uploads",
  "iml-product-email-approvals"
);

export function imlProductEmailApprovalWebPath(safeName: string): string {
  return `/uploads/iml-product-email-approvals/${safeName}`;
}

export function imlProductEmailApprovalDiskPath(safeName: string): string {
  return path.join(IML_PRODUCT_EMAIL_APPROVAL_UPLOAD_DIR, safeName);
}

export function diskPathFromProductEmailWebPath(webPath: string): string {
  const normalized = webPath.replace(/^\//, "");
  return path.join(process.cwd(), "public", normalized);
}

/** Povolí .msg / .eml (MIME často octet-stream). */
export function isAllowedEmailApprovalFile(input: {
  filename: string;
  mimeType?: string | null;
}): boolean {
  const ext = path.extname(input.filename).toLowerCase();
  if (EMAIL_EXTS.has(ext)) return true;
  const mime = (input.mimeType ?? "").toLowerCase();
  return (
    mime === "message/rfc822" ||
    mime === "application/vnd.ms-outlook" ||
    mime === "application/x-msg"
  );
}

export function emailApprovalExt(filename: string, mimeType?: string | null): string {
  const ext = path.extname(filename).toLowerCase();
  if (EMAIL_EXTS.has(ext)) return ext;
  const mime = (mimeType ?? "").toLowerCase();
  if (mime === "message/rfc822") return ".eml";
  if (mime.includes("outlook") || mime.includes("msg")) return ".msg";
  return ".msg";
}

export async function deleteAllProductEmailApprovals(
  productId: number,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const db = tx ?? prisma;
  const rows = await db.file_uploads.findMany({
    where: {
      module: IML_PRODUCT_EMAIL_APPROVAL_MODULE,
      record_id: productId,
      document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
    },
    select: { id: true, file_path: true },
  });

  for (const row of rows) {
    try {
      await unlink(diskPathFromProductEmailWebPath(row.file_path));
    } catch {
      // missing on disk
    }
  }

  await db.file_uploads.deleteMany({
    where: {
      module: IML_PRODUCT_EMAIL_APPROVAL_MODULE,
      record_id: productId,
      document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
    },
  });
}
