import { NextRequest, NextResponse } from "next/server";
import { readFile, unlink } from "fs/promises";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess, isAdmin } from "@/lib/auth-utils";
import { logImlAudit } from "@/lib/iml-audit";
import {
  IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
  IML_PRODUCT_EMAIL_APPROVAL_MODULE,
  diskPathFromProductEmailWebPath,
} from "@/lib/iml-product-email-approval-upload";

async function findEmailApprovalFile(productId: number, fileId: number) {
  return prisma.file_uploads.findFirst({
    where: {
      id: fileId,
      module: IML_PRODUCT_EMAIL_APPROVAL_MODULE,
      record_id: productId,
      document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
    },
  });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; fileId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return new NextResponse("Neautorizováno", { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "read"))) {
    return new NextResponse("Nemáte oprávnění", { status: 403 });
  }

  const productId = parseInt((await params).id, 10);
  const fileId = parseInt((await params).fileId, 10);
  if (Number.isNaN(productId) || Number.isNaN(fileId)) {
    return new NextResponse("Neplatné ID", { status: 400 });
  }

  const fileRow = await findEmailApprovalFile(productId, fileId);
  if (!fileRow) {
    return new NextResponse("Soubor nenalezen", { status: 404 });
  }

  let buf: Buffer;
  try {
    buf = await readFile(diskPathFromProductEmailWebPath(fileRow.file_path));
  } catch {
    return new NextResponse("Soubor na serveru chybí", { status: 404 });
  }

  await prisma.file_uploads.update({
    where: { id: fileRow.id },
    data: { last_accessed_at: new Date() },
  });

  const safeName = fileRow.original_filename.replace(/"/g, "");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": fileRow.mime_type || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Content-Length": String(buf.length),
      "Cache-Control": "private, no-store",
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; fileId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění smazat přílohu." }, { status: 403 });
  }

  const productId = parseInt((await params).id, 10);
  const fileId = parseInt((await params).fileId, 10);
  if (Number.isNaN(productId) || Number.isNaN(fileId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const fileRow = await findEmailApprovalFile(productId, fileId);
  if (!fileRow) {
    return NextResponse.json({ error: "Soubor nenalezen" }, { status: 404 });
  }

  const admin = await isAdmin(userId);
  if (!admin && fileRow.uploaded_by !== userId) {
    return NextResponse.json(
      { error: "Nemáte oprávnění smazat tento soubor." },
      { status: 403 }
    );
  }

  try {
    await unlink(diskPathFromProductEmailWebPath(fileRow.file_path));
  } catch {
    // missing on disk
  }

  await prisma.file_uploads.delete({ where: { id: fileId } });

  await logImlAudit({
    userId,
    action: "delete",
    tableName: "file_uploads",
    recordId: fileId,
    oldValues: {
      product_id: productId,
      document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
      original_filename: fileRow.original_filename,
    },
  });

  return NextResponse.json({ success: true });
}
