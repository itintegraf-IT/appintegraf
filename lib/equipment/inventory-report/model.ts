/**
 * Inventurní soupis (§ 30 zákona o účetnictví) a protokol inventarizačních rozdílů — čistý model
 * pro PDF i XLSX. Bez DB: řádky jsou snímky (`InventoryLineSnapshot`) — po schválení uložené,
 * před schválením spočítané za běhu (pak je `preview`).
 *
 * Ocenění řádku = cena za kus × zjištěné množství; rozdíl = cena × (zjištěno − evidováno).
 * Chybějící má zjištěno 0, položka „navíc“ má v inventuře evidováno 0. Peníze se sčítají
 * v celých haléřích (žádná plovoucí čárka), ven jdou jako text „1234.50“.
 */

import { fieldLineLabel, PROPOSED_ACTION_LABELS } from "@/lib/equipment/inventory-field-view";
import {
  SNAPSHOT_FOUND_METHODS,
  SNAPSHOT_LINE_STATUSES,
  SNAPSHOT_PROPOSED_ACTIONS,
  type InventoryLineSnapshot,
} from "@/lib/equipment/inventory-snapshot";

export type InventoryReportKind = "soupis" | "rozdily";

export const INVENTORY_REPORT_ENTITY = "Integraf, s.r.o." as const;

export const INVENTORY_METHOD_REPORT_LABELS: Record<string, string> = {
  scan: "Fyzicky — skenem štítků",
  document: "Dokladová inventura",
};

export const INVENTORY_REPORT_TITLES: Record<InventoryReportKind, string> = {
  soupis: "Inventurní soupis",
  rozdily: "Protokol inventarizačních rozdílů",
};

export const PREVIEW_WATERMARK = "NÁHLED — neschváleno";

/** Kdo a kdy akci provedl (z evidence aplikace) — tiskne se pod podpisovým blokem. */
export type InventoryReportStamp = { name: string | null; at: string };

export type InventoryReportHeader = {
  entity: typeof INVENTORY_REPORT_ENTITY;
  campaignName: string;
  /** Den „k datu“ ve tvaru YYYY-MM-DD. */
  asOfDate: string;
  /** Skupina; souhrn inventarizace null („Všechny skupiny“). */
  categoryName: string | null;
  /** Okamžiky jako ISO text; v dokumentu v pražském čase. */
  startedAt: string;
  endedAt: string | null;
  method: string;
  responsibleName: string;
  managerName: string;
  /** Odevzdání a schválení inventury skupiny z evidence (souhrn inventarizace je nemá). */
  submitted?: InventoryReportStamp | null;
  approved?: InventoryReportStamp | null;
};

/** Vstupní řádek: snímek, u souhrnu inventarizace i zodpovědný za skupinu. */
export type InventoryReportRowInput = InventoryLineSnapshot & { responsibleName?: string | null };

export type InventoryReportRow = InventoryReportRowInput & {
  /** Stav pro soupis: zjištěný počet 0 = chybí. */
  reportStatus: InventoryLineSnapshot["status"];
  /** Chybí · Nalezeno · Nalezeno jinde · Navíc · Ověřeno dokladem. */
  statusLabel: string;
  /** Evidované množství v této inventuře (u „navíc“ 0). */
  bookedQty: number;
  /** Zjištěné množství (u chybějících 0). */
  foundQty: number;
  /** Ocenění zjištěného stavu; bez ceny null. */
  value: string | null;
  /** Ocenění rozdílu; bez ceny null. */
  differenceValue: string | null;
  /** Navržené opatření česky, nebo null. */
  actionLabel: string | null;
};

export type InventoryReportTotals = {
  count: number;
  valueTotal: string;
  withoutPrice: number;
  differenceValue: string;
};

export type InventoryReportModel = {
  kind: InventoryReportKind;
  preview: boolean;
  /** Souhrn za inventarizaci — řádky nesou skupinu a zodpovědného. */
  summary: boolean;
  header: InventoryReportHeader;
  rows: InventoryReportRow[];
  totals: InventoryReportTotals;
};

// ── Peníze v haléřích ───────────────────────────────────────────────

const MONEY_RE = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** „1250.5“ → 125050 haléřů; neplatný text → null. */
export function moneyToHalere(value: string): number | null {
  const m = MONEY_RE.exec(value.trim());
  if (!m) return null;
  const halere = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -halere : halere;
}

/** 125050 → „1250.50“, -50000 → „-500.00“. */
export function halereToMoney(halere: number): string {
  const sign = halere < 0 ? "-" : "";
  const abs = Math.abs(halere);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

// ── Řádky ───────────────────────────────────────────────────────────

/** Rozdíl = chybí, nalezeno jinde, navíc nebo jiný počet (stejně jako terén a obrazovka správce). */
function isReportDifference(status: InventoryLineSnapshot["status"], row: InventoryLineSnapshot): boolean {
  if (status !== "found") return true;
  return row.countedQty != null && row.countedQty !== row.expectedQty;
}

function toReportRow(input: InventoryReportRowInput): InventoryReportRow & { halere: { value: number; diff: number } | null } {
  const reportStatus: InventoryLineSnapshot["status"] =
    input.countedQty === 0 && input.status !== "extra" ? "missing" : input.status;
  const foundQty = reportStatus === "missing" ? 0 : (input.countedQty ?? input.expectedQty);
  const bookedQty = reportStatus === "extra" ? 0 : input.expectedQty;
  const unit = input.unitPrice != null ? moneyToHalere(input.unitPrice) : null;
  const halere = unit != null ? { value: unit * foundQty, diff: unit * (foundQty - bookedQty) } : null;
  return {
    ...input,
    responsibleName: input.responsibleName ?? null,
    reportStatus,
    statusLabel: fieldLineLabel({ status: reportStatus, foundMethod: input.foundMethod }).label,
    bookedQty,
    foundQty,
    value: halere ? halereToMoney(halere.value) : null,
    differenceValue: halere ? halereToMoney(halere.diff) : null,
    actionLabel: input.proposedAction ? (PROPOSED_ACTION_LABELS[input.proposedAction] ?? null) : null,
    halere,
  };
}

const collator = new Intl.Collator("cs", { numeric: true, sensitivity: "base" });

/** Místnost řádku pro řazení: evidovaná, u „navíc“ bez evidované zjištěná. */
const sortRoom = (r: InventoryLineSnapshot) => r.expectedRoom ?? r.foundRoom;

function compareNullable(a: string | null, b: string | null): number {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
  return collator.compare(a, b);
}

export function buildInventoryReport(input: {
  kind: InventoryReportKind;
  preview: boolean;
  summary?: boolean;
  header: InventoryReportHeader;
  rows: InventoryReportRowInput[];
}): InventoryReportModel {
  const summary = input.summary ?? false;
  const all = input.rows.map(toReportRow);
  const selected = input.kind === "rozdily" ? all.filter((r) => isReportDifference(r.reportStatus, r)) : all;

  const sorted = selected
    .map((r, index) => ({ r, index }))
    .sort(
      (a, b) =>
        (summary ? collator.compare(a.r.categoryName, b.r.categoryName) : 0) ||
        compareNullable(sortRoom(a.r), sortRoom(b.r)) ||
        compareNullable(a.r.assetTag, b.r.assetTag) ||
        collator.compare(a.r.name, b.r.name) ||
        a.index - b.index
    )
    .map(({ r }) => r);

  let valueTotal = 0;
  let differenceTotal = 0;
  let withoutPrice = 0;
  const rows: InventoryReportRow[] = sorted.map(({ halere, ...row }) => {
    if (halere) {
      valueTotal += halere.value;
      differenceTotal += halere.diff;
    } else {
      withoutPrice++;
    }
    return row;
  });

  return {
    kind: input.kind,
    preview: input.preview,
    summary,
    header: input.header,
    rows,
    totals: {
      count: rows.length,
      valueTotal: halereToMoney(valueTotal),
      withoutPrice,
      differenceValue: halereToMoney(differenceTotal),
    },
  };
}

// ── Uložený snímek ──────────────────────────────────────────────────

type SnapshotFieldCheck = (v: unknown) => boolean;

const isString: SnapshotFieldCheck = (v) => typeof v === "string";
const isStringOrNull: SnapshotFieldCheck = (v) => v === null || typeof v === "string";
const isNumber: SnapshotFieldCheck = (v) => typeof v === "number" && Number.isFinite(v);
const isNumberOrNull: SnapshotFieldCheck = (v) => v === null || isNumber(v);
const isOneOf =
  (allowed: readonly string[], nullable: boolean): SnapshotFieldCheck =>
  (v) =>
    (nullable && v === null) || (typeof v === "string" && allowed.includes(v));

/** Povinná pole snímku (všechna kromě `note`) a jejich typ podle `InventoryLineSnapshot`. */
const SNAPSHOT_FIELDS: Record<Exclude<keyof InventoryLineSnapshot, "note">, SnapshotFieldCheck> = {
  assetTag: isStringOrNull,
  name: isString,
  serialNumber: isStringOrNull,
  categoryName: isString,
  expectedRoom: isStringOrNull,
  foundRoom: isStringOrNull,
  expectedQty: isNumber,
  countedQty: isNumberOrNull,
  unitPrice: isStringOrNull,
  status: isOneOf(SNAPSHOT_LINE_STATUSES, false),
  foundMethod: isOneOf(SNAPSHOT_FOUND_METHODS, true),
  foundBy: isStringOrNull,
  foundAt: isStringOrNull,
  explanation: isStringOrNull,
  proposedAction: isOneOf(SNAPSHOT_PROPOSED_ACTIONS, true),
};

/**
 * Snímek z JSON sloupce `snapshot`, ověřený pole po poli. Pole přidaná později (`note`) u starších
 * snímků chybí → null. Hodnota, která není objekt, nebo snímek s chybějícím či neplatným povinným
 * polem → null (volající pak soupis vydá jen jako náhled, ne jako finální).
 */
export function parseStoredSnapshot(json: unknown): InventoryLineSnapshot | null {
  if (json == null || typeof json !== "object" || Array.isArray(json)) return null;
  const s = json as Record<string, unknown>;
  for (const [key, check] of Object.entries(SNAPSHOT_FIELDS)) {
    if (!check(s[key])) return null;
  }
  if (s.note !== undefined && !isStringOrNull(s.note)) return null;
  return { ...(s as InventoryLineSnapshot), note: (s.note as string | null | undefined) ?? null };
}

// ── Název souboru ───────────────────────────────────────────────────

const FILE_PREFIX: Record<InventoryReportKind, string> = {
  soupis: "Inventurni-soupis",
  rozdily: "Protokol-rozdilu",
};
const FILE_PART_MAX = 60;

/** Text → ASCII bez diakritiky, slova spojená pomlčkou. */
function fileNamePart(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, FILE_PART_MAX)
    .replace(/-+$/g, "");
}

/** `Inventurni-soupis-<inventarizace>-<skupina>[-nahled].pdf` — jen ASCII (hlavička Content-Disposition). */
export function inventoryReportFileName(
  kind: InventoryReportKind,
  campaignName: string,
  categoryName: string | null,
  preview: boolean,
  ext: "pdf" | "xlsx"
): string {
  const parts = [FILE_PREFIX[kind], fileNamePart(campaignName), categoryName ? fileNamePart(categoryName) : ""];
  if (preview) parts.push("nahled");
  return `${parts.filter(Boolean).join("-")}.${ext}`;
}
