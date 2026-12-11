import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { prisma } from "@/lib/db";
import {
  MAKETY_FILE_MODULE,
  maketyFileContentDisposition,
  resolveMaketyFileDiskPath,
  sanitizeMaketyMimeType,
} from "@/lib/makety-files";
import { recordMaketyFileEvent } from "@/lib/makety-file-events";
import { notifyMaketaUsers } from "@/lib/makety-notify";
import { loadSoftproofTemplates } from "@/lib/makety-softproof-templates-db";
import {
  getSoftproofPublicChrome,
  getSoftproofTemplate,
  renderSoftproofTemplate,
} from "@/lib/makety-softproof-templates";
import {
  consumeSoftproofLink,
  findSoftproofLinkByRawToken,
  softproofLinkAccess,
  validateSoftproofDecision,
} from "@/lib/makety-softproof-links";
import { saveMaketyFileFromBuffer } from "@/lib/makety-save-file";
import {
  shouldAttachRejectPdfToEmail,
  validateSoftproofRejectPdf,
} from "@/lib/makety-softproof-reject-pdf";

export const runtime = "nodejs";

type SoftproofRejectAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
};

async function parseSoftproofDecisionBody(
  req: NextRequest,
  requiredLabelCode?: string | null
): Promise<
  | {
      ok: true;
      action: unknown;
      reason: unknown;
      rejectPdf: SoftproofRejectAttachment | null;
    }
  | { ok: false; error: string }
> {
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return { ok: false, error: "Neplatná data formuláře" };
    }
    const action = form.get("action");
    const reason = form.get("reason");
    const file = form.get("file");

    let rejectPdf: SoftproofRejectAttachment | null = null;
    if (file != null && file !== "") {
      if (!(file instanceof File)) {
        return { ok: false, error: "Neplatná příloha" };
      }
      if (file.size > 0) {
        const buf = Buffer.from(await file.arrayBuffer());
        const checked = validateSoftproofRejectPdf({
          filename: file.name,
          mimeType: file.type,
          size: file.size,
          content: buf,
          requiredLabelCode,
        });
        if (!checked.ok) return { ok: false, error: checked.error };
        rejectPdf = {
          filename: checked.filename,
          content: checked.content,
          contentType: checked.contentType,
        };
      }
    }

    return { ok: true, action, reason, rejectPdf };
  }

  let body: { action?: unknown; reason?: unknown };
  try {
    body = await req.json();
  } catch {
    return { ok: false, error: "Neplatný JSON" };
  }
  return { ok: true, action: body.action, reason: body.reason, rejectPdf: null };
}

function jsonError(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status });
}

async function resolveLink(rawToken: string) {
  const link = await findSoftproofLinkByRawToken(rawToken);
  if (!link) return { error: jsonError(404, { status: "missing", message: "Odkaz nenalezen" }) };

  const templates = await loadSoftproofTemplates();
  const template = getSoftproofTemplate(templates, link.locale);
  const access = softproofLinkAccess(link);
  const rendered = renderSoftproofTemplate(template, {
    maketaId: link.maketa_id,
    pageUrl: "",
  });

  if (access === "used") {
    return {
      error: jsonError(410, {
        status: "used",
        message: rendered.usedMessage,
        locale: link.locale,
        texts: getSoftproofPublicChrome(link.locale),
      }),
    };
  }
  if (access === "expired" || access === "revoked") {
    return {
      error: jsonError(410, {
        status: "expired",
        message: rendered.expiredMessage,
        locale: link.locale,
        texts: getSoftproofPublicChrome(link.locale),
      }),
    };
  }

  const maketa = await prisma.makety.findFirst({
    where: { id: link.maketa_id, work_type: "grafika" },
    select: {
      id: true,
      order_number: true,
      job_number: true,
      label_code: true,
      status: true,
      created_by: true,
      assignee_user_id: true,
      prepress_user_id: true,
      final_approver_user_id: true,
    },
  });
  if (!maketa) {
    return { error: jsonError(404, { status: "missing", message: "Zakázka nenalezena" }) };
  }

  const fileRow = await prisma.file_uploads.findFirst({
    where: { id: link.file_id, module: MAKETY_FILE_MODULE, record_id: link.maketa_id },
  });
  if (!fileRow) {
    return { error: jsonError(404, { status: "missing", message: "Soubor nenalezen" }) };
  }

  return { link, maketa, fileRow, rendered };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const raw = decodeURIComponent((await params).token);
    const resolved = await resolveLink(raw);
    if ("error" in resolved) return resolved.error;

    const { link, maketa, fileRow, rendered } = resolved;
    const wantFile = req.nextUrl.searchParams.get("file") === "1";
    const asDownload = req.nextUrl.searchParams.get("download") === "1";

    if (wantFile || asDownload) {
      const diskPath = resolveMaketyFileDiskPath(fileRow.file_path);
      if (!diskPath) return new NextResponse("Neplatná cesta k souboru", { status: 500 });
      let buf: Buffer;
      try {
        buf = await readFile(diskPath);
      } catch {
        return new NextResponse("Soubor na serveru chybí", { status: 404 });
      }

      await prisma.file_uploads.update({
        where: { id: fileRow.id },
        data: { last_accessed_at: new Date() },
      });
      // Logovat jen explicitní stažení, ne inline náhled (?file=1).
      if (asDownload) {
        await recordMaketyFileEvent({
          maketaId: maketa.id,
          fileId: fileRow.id,
          eventType: "softproof_downloaded",
          userId: null,
          meta: { filename: fileRow.original_filename, locale: link.locale },
        });
      }

      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": sanitizeMaketyMimeType(fileRow.mime_type),
          "Content-Disposition": maketyFileContentDisposition(
            fileRow.original_filename,
            asDownload ? "attachment" : "inline"
          ),
          "Content-Length": String(buf.length),
          "Cache-Control": "private, no-store",
        },
      });
    }

    const mime = sanitizeMaketyMimeType(fileRow.mime_type);
    return NextResponse.json({
      status: "ok",
      locale: link.locale,
      fileName: fileRow.original_filename,
      mime,
      canPreview: mime === "application/pdf" || mime.startsWith("image/"),
      labelCode: maketa.label_code,
      orderNumber: maketa.job_number || maketa.order_number,
      maketaId: maketa.id,
      texts: {
        pageTitle: rendered.pageTitle,
        pageHint: rendered.pageHint,
        downloadLabel: rendered.downloadLabel,
        approveLabel: rendered.approveLabel,
        rejectLabel: rendered.rejectLabel,
        rejectReasonLabel: rendered.rejectReasonLabel,
        legalHtml: rendered.legalHtml,
        ...getSoftproofPublicChrome(link.locale),
      },
    });
  } catch (e) {
    console.error("GET /api/public/softproof/[token]", e);
    return NextResponse.json({ error: "Chyba při načítání" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const raw = decodeURIComponent((await params).token);
    const resolved = await resolveLink(raw);
    if ("error" in resolved) return resolved.error;

    const { link, maketa, fileRow } = resolved;
    const parsed = await parseSoftproofDecisionBody(req, maketa.label_code);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const decision = validateSoftproofDecision(parsed.action, parsed.reason);
    if (!decision.ok) {
      return NextResponse.json({ error: decision.error }, { status: 400 });
    }

    // PDF příloha jen u zamítnutí; u approve se ignoruje.
    const rejectPdf =
      decision.action === "rejected" ? parsed.rejectPdf : null;

    // Uložit PDF před spotřebováním odkazu — při chybě může klient zkusit znovu.
    let savedRejectFileId: number | null = null;
    let savedRejectFilename: string | null = null;
    if (rejectPdf) {
      try {
        const saved = await saveMaketyFileFromBuffer({
          maketaId: maketa.id,
          uploadedBy: link.created_by,
          documentType: "client_reject_notes",
          originalFilename: rejectPdf.filename,
          content: rejectPdf.content,
          mimeType: rejectPdf.contentType,
        });
        savedRejectFileId = saved.id;
        savedRejectFilename = saved.original_filename;
      } catch (e) {
        console.error("softproof reject PDF persist", e);
        return NextResponse.json(
          { error: "Nepodařilo se uložit PDF s připomínkami" },
          { status: 500 }
        );
      }
    }

    const consumed = await consumeSoftproofLink({
      id: link.id,
      action: decision.action,
      reason: decision.reason,
    });
    if (!consumed) {
      return NextResponse.json(
        { status: "used", message: "Tento odkaz již byl použit." },
        { status: 410 }
      );
    }

    const emailAttachment =
      rejectPdf && shouldAttachRejectPdfToEmail(rejectPdf.content.length)
        ? {
            filename: rejectPdf.filename,
            content: rejectPdf.content,
            contentType: rejectPdf.contentType,
          }
        : undefined;

    const notifyPreview =
      decision.action === "approved"
        ? `Klient schválil softproof (${fileRow.original_filename}) z odkazu odeslaného na ${link.sent_to_email}.`
        : [
            `Klient zamítl softproof (${fileRow.original_filename}) z odkazu odeslaného na ${link.sent_to_email}.`,
            savedRejectFilename
              ? `PDF připomínek klienta („${savedRejectFilename}“, typ Připomínky klienta) je u zakázky v aplikaci${
                  emailAttachment ? " a u malých souborů i v e-mailu" : ""
                }.`
              : null,
            `\nDůvod:\n${decision.reason}`,
          ]
            .filter(Boolean)
            .join("\n");

    if (decision.action === "rejected") {
      await prisma.makety.update({
        where: { id: maketa.id },
        data: { status: "in_progress" },
      });
      await prisma.makety_status_log.create({
        data: {
          maketa_id: maketa.id,
          from_status: maketa.status,
          to_status: "in_progress",
          user_id: link.created_by,
          comment: decision.reason,
        },
      });
    }

    // Panel Komentáře (autor = odesílatel softproofu; text začíná „Klient …“).
    await prisma.makety_comments.create({
      data: {
        maketa_id: maketa.id,
        user_id: link.created_by,
        body: notifyPreview,
      },
    });

    await recordMaketyFileEvent({
      maketaId: maketa.id,
      fileId: fileRow.id,
      eventType: decision.action === "approved" ? "client_approved" : "client_rejected",
      userId: null,
      meta: {
        filename: fileRow.original_filename,
        to_email: link.sent_to_email,
        reason: decision.reason,
        ...(savedRejectFileId != null
          ? {
              had_reject_pdf: true,
              reject_pdf_filename: savedRejectFilename,
              reject_pdf_file_id: savedRejectFileId,
            }
          : {}),
      },
    });

    const notifyOrderNumber = maketa.job_number || maketa.order_number;

    if (decision.action === "approved") {
      await notifyMaketaUsers({
        maketaId: maketa.id,
        userIds: [maketa.created_by],
        bodyPreview: notifyPreview,
        orderNumber: notifyOrderNumber,
        kind: "client_approved",
        workType: "grafika",
      });
    } else {
      await notifyMaketaUsers({
        maketaId: maketa.id,
        userIds: [
          maketa.assignee_user_id,
          maketa.created_by,
          maketa.final_approver_user_id,
        ],
        bodyPreview: notifyPreview,
        orderNumber: notifyOrderNumber,
        kind: "client_rejected",
        workType: "grafika",
        attachment: emailAttachment,
      });
    }

    return NextResponse.json({ success: true, action: decision.action });
  } catch (e) {
    console.error("POST /api/public/softproof/[token]", e);
    return NextResponse.json({ error: "Chyba při uložení rozhodnutí" }, { status: 500 });
  }
}
