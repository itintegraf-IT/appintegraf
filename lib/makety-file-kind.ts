/** Typ přílohy u makety/grafiky (`file_uploads.document_type`). */
export const MAKETY_FILE_KINDS = [
  "softproof",
  "print_data",
  "client_source",
  "other",
  "client_reject_notes",
] as const;
export type MaketyFileKind = (typeof MAKETY_FILE_KINDS)[number];

/** Typy, které smí uživatel ručně nahrát / přepnout. */
export const MAKETY_UPLOADABLE_FILE_KINDS = [
  "softproof",
  "print_data",
  "client_source",
  "other",
] as const;
export type MaketyUploadableFileKind = (typeof MAKETY_UPLOADABLE_FILE_KINDS)[number];

export function isMaketyFileKind(value: string): value is MaketyFileKind {
  return MAKETY_FILE_KINDS.includes(value as MaketyFileKind);
}

export function isMaketyUploadableFileKind(
  value: string
): value is MaketyUploadableFileKind {
  return MAKETY_UPLOADABLE_FILE_KINDS.includes(value as MaketyUploadableFileKind);
}

export function parseMaketyFileKind(
  raw: string | null | undefined
): MaketyFileKind | null {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  return isMaketyFileKind(v) ? v : null;
}

/** Prohlížeč klienta smí otevřít/stáhnout jen softproof. */
export function isSoftproofDocumentType(
  raw: string | null | undefined
): boolean {
  return parseMaketyFileKind(raw) === "softproof";
}

export function isClientRejectNotesDocumentType(
  raw: string | null | undefined
): boolean {
  return parseMaketyFileKind(raw) === "client_reject_notes";
}

export function isClientSourceDocumentType(
  raw: string | null | undefined
): boolean {
  return parseMaketyFileKind(raw) === "client_source";
}

/** Vyžaduje typ povolený pro ruční upload / změnu typu. */
export function requireMaketyFileKind(
  raw: string | null | undefined
): { ok: true; kind: MaketyUploadableFileKind } | { ok: false; error: string } {
  const kind = parseMaketyFileKind(raw);
  if (!kind || !isMaketyUploadableFileKind(kind)) {
    return {
      ok: false,
      error:
        "Vyberte typ souboru: softproof, tisková data, podklad od klienta nebo jiné",
    };
  }
  return { ok: true, kind };
}

export function maketyFileKindLabel(kind: string | null | undefined): string {
  switch (kind) {
    case "softproof":
      return "Softproof (náhled)";
    case "print_data":
      return "Tisková data";
    case "client_source":
      return "Podklad od klienta";
    case "other":
      return "Jiné";
    case "client_reject_notes":
      return "Připomínky klienta";
    default:
      return "Bez typu";
  }
}

export function maketyFileKindBadgeClass(kind: string | null | undefined): string {
  switch (kind) {
    case "softproof":
      return "bg-sky-100 text-sky-800";
    case "print_data":
      return "bg-violet-100 text-violet-800";
    case "client_source":
      return "bg-orange-100 text-orange-900 ring-1 ring-orange-300";
    case "other":
      return "bg-gray-100 text-gray-700";
    case "client_reject_notes":
      return "bg-amber-100 text-amber-900 ring-1 ring-amber-300";
    default:
      return "bg-amber-50 text-amber-800";
  }
}

/** Rámeček řádku v Dokumentaci — podklad od klienta výrazně odlišný. */
export function maketyFileKindRowClass(kind: string | null | undefined): string {
  if (parseMaketyFileKind(kind) === "client_source") {
    return "rounded-lg border-2 border-orange-400 bg-orange-50 px-2 py-2 text-sm";
  }
  return "rounded-lg border border-gray-100 px-2 py-2 text-sm";
}
