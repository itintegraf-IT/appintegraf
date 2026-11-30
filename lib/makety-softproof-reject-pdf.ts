/** Max. velikost PDF od klienta při zamítnutí softproofu (uložení na disk). */
export const SOFTPROOF_REJECT_PDF_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Max. velikost SMTP přílohy (base64 ~+33 %). Nad limitem jde jen odkaz do aplikace.
 */
export const SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES = 5 * 1024 * 1024;

export const CLIENT_REJECT_NOTES_FILENAME_PREFIX = "pripominky-klienta-";

/** Prefix názvu souboru, aby bylo v seznamu jasné, že jde o připomínky. */
export function buildClientRejectNotesFilename(
  raw: string | null | undefined
): string {
  const sanitized = sanitizeRejectPdfFilename(raw);
  if (sanitized.toLowerCase().startsWith(CLIENT_REJECT_NOTES_FILENAME_PREFIX)) {
    return sanitized;
  }
  return `${CLIENT_REJECT_NOTES_FILENAME_PREFIX}${sanitized}`;
}

export type SoftproofRejectPdfOk = {
  ok: true;
  filename: string;
  content: Buffer;
  contentType: "application/pdf";
};

export type SoftproofRejectPdfErr = {
  ok: false;
  error: string;
};

/**
 * Validuje volitelné PDF od klienta při zamítnutí softproofu.
 * Po validaci se ukládá na disk (typ Připomínky klienta) a volitelně jde do SMTP.
 */
export function validateSoftproofRejectPdf(input: {
  filename?: string | null;
  mimeType?: string | null;
  size?: number | null;
  content: Buffer;
}): SoftproofRejectPdfOk | SoftproofRejectPdfErr {
  const content = input.content;
  if (!content || content.length === 0) {
    return { ok: false, error: "Prázdný soubor" };
  }
  if (content.length > SOFTPROOF_REJECT_PDF_MAX_BYTES) {
    return {
      ok: false,
      error: `PDF smí mít nejvýše ${SOFTPROOF_REJECT_PDF_MAX_BYTES / (1024 * 1024)} MB`,
    };
  }

  const declaredSize =
    typeof input.size === "number" && Number.isFinite(input.size) ? input.size : content.length;
  if (declaredSize > SOFTPROOF_REJECT_PDF_MAX_BYTES) {
    return {
      ok: false,
      error: `PDF smí mít nejvýše ${SOFTPROOF_REJECT_PDF_MAX_BYTES / (1024 * 1024)} MB`,
    };
  }

  const mime = (input.mimeType ?? "").toLowerCase().trim();
  const rawName = (input.filename ?? "").trim().toLowerCase();
  const looksPdfName = rawName.endsWith(".pdf");
  const mimeOk =
    mime === "application/pdf" || mime === "application/x-pdf" || mime === "";

  if (!mimeOk && !looksPdfName) {
    return { ok: false, error: "Příloha musí být PDF" };
  }

  const filename = buildClientRejectNotesFilename(input.filename);

  // Magic bytes %PDF
  if (content.length < 4 || content.subarray(0, 4).toString("ascii") !== "%PDF") {
    return { ok: false, error: "Soubor nevypadá jako platné PDF" };
  }

  return {
    ok: true,
    filename,
    content,
    contentType: "application/pdf",
  };
}

/** Má se PDF přiložit do SMTP, nebo jen odkazovat do aplikace? */
export function shouldAttachRejectPdfToEmail(byteLength: number): boolean {
  return byteLength > 0 && byteLength <= SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES;
}

export function sanitizeRejectPdfFilename(raw: string | null | undefined): string {
  const base = (raw ?? "").trim().replace(/[\\/]+/g, "_").replace(/[^\w.\- ()\[\]]+/g, "_");
  const cleaned = base.slice(0, 180) || "pripominky.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}
