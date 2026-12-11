/**
 * Konstanty modulu IML – enum-like definice sdílené mezi UI komponentami
 * a (volitelně) API validací. Bez externích závislostí, aby to šlo použít
 * jak na klientovi, tak na serveru.
 */

/**
 * Povolené stavy IML položky (`iml_products.item_status`).
 * Pořadí ovlivňuje výchozí řazení v <select>.
 */
export const IML_ITEM_STATUSES = [
  "aktivní",
  "archivní",
  "testovací",
  "zablokovaná",
  "neaktivní",
  "Změna dat",
  "rozpracováno grafikem",
  "chyba",
] as const;

export type ImlItemStatus = (typeof IML_ITEM_STATUSES)[number];

/** Po změně / smazání / nahrazení tiskových PDF (chování jako neaktivní pro objednávky). */
export const IML_ITEM_STATUS_DATA_CHANGE: ImlItemStatus = "Změna dat";

/**
 * Label pro <option> – v tuto chvíli jen capitalized value, ale necháváme
 * jako funkci, kdyby bylo potřeba i18n / pretty-printing.
 */
export function imlItemStatusLabel(status: string): string {
  if (!status) return "";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** Povolené stavy objednávky (`iml_orders.status`). */
export const IML_ORDER_STATUSES = [
  "nová",
  "exportovaná",
  "uvolněno do výroby",
  "archív",
  "zrušená",
] as const;

export type ImlOrderStatus = (typeof IML_ORDER_STATUSES)[number];

export const IML_ORDER_STATUS_EXPORTED: ImlOrderStatus = "exportovaná";
export const IML_ORDER_STATUS_RELEASED: ImlOrderStatus = "uvolněno do výroby";
export const IML_ORDER_STATUS_ARCHIVE: ImlOrderStatus = "archív";

/** Objednávka ve stavu uvolnění do výroby (zámek obsahu). */
export function isImlOrderReleased(status: string | null | undefined): boolean {
  return normalizeImlOrderStatus(status) === IML_ORDER_STATUS_RELEASED;
}

/** Legacy stavy → zobrazení / výběr v nové sadě. */
const LEGACY_ORDER_STATUS_MAP: Record<string, ImlOrderStatus> = {
  potvrzená: "nová",
  odeslaná: "exportovaná",
  dokončená: "uvolněno do výroby",
};

export function normalizeImlOrderStatus(status: string | null | undefined): string {
  const raw = (status ?? "").trim();
  if (!raw) return "nová";
  if ((IML_ORDER_STATUSES as readonly string[]).includes(raw)) return raw;
  return LEGACY_ORDER_STATUS_MAP[raw] ?? raw;
}

export function imlOrderStatusLabel(status: string): string {
  const n = normalizeImlOrderStatus(status);
  if (!n) return "";
  return n.charAt(0).toUpperCase() + n.slice(1);
}

export function isImlOrderStatus(value: string): value is ImlOrderStatus {
  return (IML_ORDER_STATUSES as readonly string[]).includes(value);
}

/** Typ dokumentu objednávky (`iml_orders.document_kind`). */
export const IML_ORDER_DOCUMENT_KINDS = [
  { value: "nabidka", label: "Nabídka (N)", prefix: "N" },
  { value: "zakazka", label: "Zakázka (A)", prefix: "A" },
] as const;

export type ImlOrderDocumentKind = (typeof IML_ORDER_DOCUMENT_KINDS)[number]["value"];

export function normalizeImlOrderDocumentKind(
  raw: unknown
): ImlOrderDocumentKind {
  return raw === "nabidka" ? "nabidka" : "zakazka";
}

export function imlOrderDocumentKindLabel(kind: string | null | undefined): string {
  const k = normalizeImlOrderDocumentKind(kind);
  return IML_ORDER_DOCUMENT_KINDS.find((d) => d.value === k)?.label ?? k;
}

/** Typ etikety na záložce Tisková data (`iml_products.label_type`). */
export const IML_LABEL_TYPES = [
  { value: "rezana", label: "Řezaná" },
  { value: "s_vysekem", label: "S výsekem" },
] as const;

export type ImlLabelType = (typeof IML_LABEL_TYPES)[number]["value"];

export function imlLabelTypeLabel(value: string | null | undefined): string {
  if (!value) return "";
  return IML_LABEL_TYPES.find((t) => t.value === value)?.label ?? value;
}

/** Druh produktu v katalogu IML (`iml_products.product_kind`). */
export const IML_PRODUCT_KINDS = [
  { value: "iml", label: "IML (plast)" },
  { value: "etikety", label: "Etikety (papír)" },
] as const;

export type ImlProductKind = (typeof IML_PRODUCT_KINDS)[number]["value"];

export const DEFAULT_IML_PRODUCT_KIND: ImlProductKind = "iml";

export function imlProductKindLabel(value: string | null | undefined): string {
  if (!value) return imlProductKindLabel(DEFAULT_IML_PRODUCT_KIND);
  return IML_PRODUCT_KINDS.find((k) => k.value === value)?.label ?? value;
}

/** Stav schválení tiskových dat (`iml_products.approval_status`). */
export const IML_APPROVAL_STATUSES = [
  "máme",
  "nemáme",
  "řeší grafik",
] as const;

export type ImlApprovalStatus = (typeof IML_APPROVAL_STATUSES)[number];

/** Počet barev na záložce Tisková data (`iml_products.color_count`). */
export const IML_COLOR_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Verze tiskových dat (`iml_products.print_data_version`). */
export const IML_PRINT_DATA_VERSIONS = ["AK1", "AK2", "AK3", "AK4", "AK5", "AK6"] as const;
