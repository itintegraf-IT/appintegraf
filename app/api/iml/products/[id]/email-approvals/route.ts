import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { logImlAudit } from "@/lib/iml-audit";
import {
  IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
  IML_PRODUCT_EMAIL_APPROVAL_MAX_BYTES,
  IML_PRODUCT_EMAIL_APPROVAL_MODULE,
  IML_PRODUCT_EMAIL_APPROVAL_UPLOAD_DIR,
  emailApprovalExt,
  imlProductEmailApprovalDiskPath,
  imlProductEmailApprovalWebPath,
  isAllowedEmailApprovalFile,
} from "@/lib/iml-product-email-approval-upload";

function todayDateOnly(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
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
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const productId = parseInt((await params).id, 10);
  if (Number.isNaN(productId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const exists = await prisma.iml_products.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!exists) {
    return NextResponse.json({ error: "Produkt nenalezen" }, { status: 404 });
  }

  const files = await prisma.file_uploads.findMany({
    where: {
      module: IML_PRODUCT_EMAIL_APPROVAL_MODULE,
      record_id: productId,
      document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
    },
    orderBy: { created_at: "desc" },
    include: {
      users: { select: { first_name: true, last_name: true } },
    },
  });

  return NextResponse.json({ files });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "write"))) {
    return NextResponse.json(
      { error: "Nemáte oprávnění nahrávat schválení." },
      { status: 403 }
    );
  }

  const productId = parseInt((await params).id, 10);
  if (Number.isNaN(productId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const product = await prisma.iml_products.findUnique({
    where: { id: productId },
    select: {
      id: true,
      ig_code: true,
      internal_note: true,
      approval_status: true,
      approval_date: true,
    },
  });
  if (!product) {
    return NextResponse.json({ error: "Produkt nenalezen" }, { status: 404 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  const noteRaw = formData.get("note");
  const markApproved = formData.get("mark_approved");
  const shouldMarkApproved =
    markApproved === "1" || markApproved === "true" || markApproved === "on";

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Vyberte soubor .msg nebo .eml." }, { status: 400 });
  }

  const mime = file.type || "application/octet-stream";
  if (!isAllowedEmailApprovalFile({ filename: file.name, mimeType: mime })) {
    return NextResponse.json(
      { error: "Povolené jsou jen e-mailové soubory .msg nebo .eml." },
      { status: 400 }
    );
  }
  if (file.size > IML_PRODUCT_EMAIL_APPROVAL_MAX_BYTES) {
    return NextResponse.json({ error: "Soubor je větší než 20 MB." }, { status: 400 });
  }

  await mkdir(IML_PRODUCT_EMAIL_APPROVAL_UPLOAD_DIR, { recursive: true });

  const ext = emailApprovalExt(file.name, mime);
  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 12)}${ext}`;
  const diskPath = imlProductEmailApprovalDiskPath(safeName);
  const webPath = imlProductEmailApprovalWebPath(safeName);

  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(diskPath, buf);

  const note =
    typeof noteRaw === "string" && noteRaw.trim() ? noteRaw.trim().slice(0, 2000) : null;

  const uploader = await prisma.users.findUnique({
    where: { id: userId },
    select: { first_name: true, last_name: true },
  });
  const uploaderName = uploader
    ? `${uploader.first_name} ${uploader.last_name}`.trim()
    : `uživatel #${userId}`;
  const stamp = new Date().toLocaleString("cs-CZ");
  const noteLine = [
    `[Schválení e-mailem ${stamp} — ${uploaderName}]`,
    note || null,
    `Soubor: ${file.name}`,
  ]
    .filter(Boolean)
    .join("\n");

  const nextInternalNote = product.internal_note?.trim()
    ? `${product.internal_note.trim()}\n\n${noteLine}`
    : noteLine;

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.file_uploads.create({
      data: {
        filename: safeName,
        original_filename: file.name.slice(0, 250),
        file_path: webPath,
        file_size: buf.length,
        mime_type: mime.slice(0, 100),
        module: IML_PRODUCT_EMAIL_APPROVAL_MODULE,
        document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
        record_id: productId,
        uploaded_by: userId,
        is_public: false,
      },
      include: {
        users: { select: { first_name: true, last_name: true } },
      },
    });

    await tx.iml_products.update({
      where: { id: productId },
      data: {
        internal_note: nextInternalNote.slice(0, 65000),
        ...(shouldMarkApproved
          ? {
              approval_status: "máme",
              approval_date: product.approval_date ?? todayDateOnly(),
            }
          : {}),
        last_edited_by: uploaderName.slice(0, 255),
      },
    });

    return created;
  });

  await logImlAudit({
    userId,
    action: "create",
    tableName: "file_uploads",
    recordId: row.id,
    newValues: {
      product_id: productId,
      document_type: IML_PRODUCT_EMAIL_APPROVAL_DOC_TYPE,
      original_filename: row.original_filename,
      mark_approved: shouldMarkApproved,
    },
  });

  return NextResponse.json({
    file: row,
    product: {
      approval_status: shouldMarkApproved ? "máme" : product.approval_status,
      approval_date: shouldMarkApproved
        ? (product.approval_date ?? todayDateOnly()).toISOString().slice(0, 10)
        : product.approval_date,
      internal_note: nextInternalNote.slice(0, 65000),
    },
  });
}
