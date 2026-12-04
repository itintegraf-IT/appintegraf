/** Max. velikost PDF od klienta při zamítnutí softproofu (uložení na disk). */
export const SOFTPROOF_REJECT_PDF_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Max. velikost SMTP přílohy (base64 ~+33 %). Nad limitem jde jen odkaz do aplikace.
 */
export const SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES = 5 * 1024 * 1024;

export const CLIENT_REJECT_NOTES_FILENAME_PREFIX = "pripominky-klienta-";

export const SOFTPROOF_REJECT_PDF_LABEL_MISMATCH =
  "Nesouhlasí kód etikety, ke kterému dáváte korekturu. Prosím opravit.";

/** Sjednocení `-` / `_` / mezer pro porovnání kódu etikety v názvu souboru. */
export function normalizeLabelCodeForFilenameMatch(value: string): string {
  return value.trim().toLowerCase().replace(/[-_\s]+/g, "-");
}

/**
 * True, pokud název souboru obsahuje kód etikety (case-insensitive, `-`/`_`/mezery sjednoceny).
 * Prázdný expected → true (kontrolu nelze vynutit).
 */
export function filenameContainsLabelCode(
  filename: string | null | undefined,
  labelCode: string | null | undefined
): boolean {
  const expected = normalizeLabelCodeForFilenameMatch(labelCode ?? "");
  if (!expected) return true;
  const name = normalizeLabelCodeForFilenameMatch(filename ?? "");
  return name.includes(expected);
}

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
  /** Kód etikety z odchozího softproofu — musí být v originálním názvu souboru. */
  requiredLabelCode?: string | null;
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

  if (!filenameContainsLabelCode(input.filename, input.requiredLabelCode)) {
    return { ok: false, error: SOFTPROOF_REJECT_PDF_LABEL_MISMATCH };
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
