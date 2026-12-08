/**
 * Sloupce soupisu a protokolu rozdílů — jedna definice pro PDF i XLSX, ať oba výstupy
 * nesou stejné údaje ve stejném pořadí. Plus české formátování (peníze, data) pro dokument.
 */

import { formatAsOfDate, formatMoment } from "@/lib/equipment/inventory-campaign-view";
import {
  INVENTORY_REPORT_TITLES,
  type InventoryReportModel,
  type InventoryReportRow,
} from "@/lib/equipment/inventory-report/model";

/** Řádek bez ceny: v buňce ceny i ocenění. */
export const WITHOUT_PRICE_LABEL = "bez ocenění";
export const ALL_GROUPS_LABEL = "Všechny skupiny";
const NBSP = " ";

/** „-1234567.5“ → „-1 234 567,50“ (mezery nezlomitelné). */
export function formatMoneyCz(value: string): string {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(value);
  if (!m) return value;
  const int = m[2].replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${m[1] ? "−" : ""}${int},${(m[3] ?? "").padEnd(2, "0").slice(0, 2)}`;
}

export const formatMoneyCzk = (value: string) => `${formatMoneyCz(value)}${NBSP}Kč`;

/** „31. 12. 2026“ z YYYY-MM-DD. */
export const formatReportDate = (isoDate: string) => formatAsOfDate(isoDate);

/** „5. 12. 2026 10:05“ v pražském čase; bez hodnoty „—“. */
export const formatReportMoment = (iso: string | null) => formatMoment(iso) ?? "—";

export type ReportColumn = {
  key: string;
  /** Záhlaví sloupce. */
  title: string;
  /** Poměrná šířka v PDF (body) a šířka v XLSX (znaky). */
  pdfWidth: number;
  xlsxWidth: number;
  align: "left" | "right";
  /** Text buňky po odstavcích (PDF zalamuje každý zvlášť). */
  text: (row: InventoryReportRow, index: number) => string[];
  /** Hodnota do XLSX: číslo zůstane číslem, `money` = formát na 2 desetinná místa. */
  cell: (row: InventoryReportRow, index: number) => { v: string | number | null; money?: boolean };
};

const opt = (s: string | null | undefined) => (s && s.trim() ? [s.trim()] : []);
const money = (v: string | null) => (v != null ? [formatMoneyCz(v)] : [WITHOUT_PRICE_LABEL]);
const moneyCell = (v: string | null) => (v != null ? { v: Number(v), money: true } : { v: WITHOUT_PRICE_LABEL });

const COLUMNS: Record<string, ReportColumn> = {
  index: {
    key: "index", title: "Č.", pdfWidth: 22, xlsxWidth: 6, align: "right",
    text: (_r, i) => [String(i + 1)], cell: (_r, i) => ({ v: i + 1 }),
  },
  assetTag: {
    key: "assetTag", title: "Inv. číslo", pdfWidth: 46, xlsxWidth: 12, align: "left",
    text: (r) => opt(r.assetTag), cell: (r) => ({ v: r.assetTag }),
  },
  name: {
    key: "name", title: "Název", pdfWidth: 118, xlsxWidth: 40, align: "left",
    text: (r) => [r.name], cell: (r) => ({ v: r.name }),
  },
  serial: {
    key: "serial", title: "Výrobní číslo", pdfWidth: 58, xlsxWidth: 18, align: "left",
    text: (r) => opt(r.serialNumber), cell: (r) => ({ v: r.serialNumber }),
  },
  category: {
    key: "category", title: "Skupina", pdfWidth: 58, xlsxWidth: 24, align: "left",
    text: (r) => [r.categoryName], cell: (r) => ({ v: r.categoryName }),
  },
  responsible: {
    key: "responsible", title: "Zodpovědný", pdfWidth: 56, xlsxWidth: 20, align: "left",
    text: (r) => opt(r.responsibleName), cell: (r) => ({ v: r.responsibleName ?? null }),
  },
  expectedRoom: {
    key: "expectedRoom", title: "Místnost evidovaná", pdfWidth: 62, xlsxWidth: 22, align: "left",
    text: (r) => opt(r.expectedRoom), cell: (r) => ({ v: r.expectedRoom }),
  },
  foundRoom: {
    key: "foundRoom", title: "Místnost zjištěná", pdfWidth: 62, xlsxWidth: 22, align: "left",
    text: (r) => opt(r.foundRoom), cell: (r) => ({ v: r.foundRoom }),
  },
  bookedQty: {
    key: "bookedQty", title: "Množ. evid.", pdfWidth: 36, xlsxWidth: 10, align: "right",
    text: (r) => [String(r.bookedQty)], cell: (r) => ({ v: r.bookedQty }),
  },
  foundQty: {
    key: "foundQty", title: "Množ. zjišť.", pdfWidth: 36, xlsxWidth: 10, align: "right",
    text: (r) => [String(r.foundQty)], cell: (r) => ({ v: r.foundQty }),
  },
  unitPrice: {
    key: "unitPrice", title: "Cena za kus (Kč)", pdfWidth: 50, xlsxWidth: 14, align: "right",
    text: (r) => money(r.unitPrice), cell: (r) => moneyCell(r.unitPrice),
  },
  value: {
    key: "value", title: "Ocenění (Kč)", pdfWidth: 54, xlsxWidth: 14, align: "right",
    text: (r) => money(r.value), cell: (r) => moneyCell(r.value),
  },
  difference: {
    key: "difference", title: "Rozdíl ocenění (Kč)", pdfWidth: 56, xlsxWidth: 16, align: "right",
    text: (r) => money(r.differenceValue), cell: (r) => moneyCell(r.differenceValue),
  },
  status: {
    key: "status", title: "Stav", pdfWidth: 50, xlsxWidth: 16, align: "left",
    text: (r) => [r.statusLabel], cell: (r) => ({ v: r.statusLabel }),
  },
  foundBy: {
    key: "foundBy", title: "Zjistil (kdo, kdy)", pdfWidth: 70, xlsxWidth: 30, align: "left",
    text: (r) => [...opt(r.foundBy), ...(r.foundAt ? [formatReportMoment(r.foundAt)] : [])],
    cell: (r) => ({ v: [r.foundBy, r.foundAt ? formatReportMoment(r.foundAt) : null].filter(Boolean).join(", ") || null }),
  },
  note: {
    key: "note", title: "Poznámka / doklad", pdfWidth: 72, xlsxWidth: 24, align: "left",
    text: (r) => opt(r.note), cell: (r) => ({ v: r.note }),
  },
  explanation: {
    key: "explanation", title: "Vysvětlení", pdfWidth: 130, xlsxWidth: 50, align: "left",
    text: (r) => [...opt(r.explanation), ...opt(r.actionLabel)],
    cell: (r) => ({ v: [r.explanation?.trim(), r.actionLabel].filter(Boolean).join(" — ") || null }),
  },
};

const SOUPIS = ["index", "assetTag", "name", "serial", "expectedRoom", "foundRoom", "bookedQty", "foundQty", "unitPrice", "value", "status", "foundBy", "note"];
const ROZDILY = ["index", "assetTag", "name", "serial", "expectedRoom", "foundRoom", "bookedQty", "foundQty", "unitPrice", "difference", "status", "explanation"];

/** Sloupce podle druhu; souhrn inventarizace má za výrobním číslem Skupinu a Zodpovědného. */
export function reportColumns(m: Pick<InventoryReportModel, "kind" | "summary">): ReportColumn[] {
  const keys = [...(m.kind === "soupis" ? SOUPIS : ROZDILY)];
  if (m.summary) keys.splice(keys.indexOf("serial") + 1, 0, "category", "responsible");
  return keys.map((k) => COLUMNS[k]);
}

/** Nadpis dokumentu. */
export function reportTitle(m: Pick<InventoryReportModel, "kind" | "summary">): string {
  return `${INVENTORY_REPORT_TITLES[m.kind]}${m.summary ? " — souhrn inventarizace" : ""}`;
}

/** Údaje hlavičky jako dvojice popisek–hodnota (stejné v PDF i XLSX). */
export function reportHeaderFields(m: InventoryReportModel): { label: string; value: string }[] {
  const h = m.header;
  return [
    { label: "Účetní jednotka", value: h.entity },
    { label: "Inventarizace", value: h.campaignName },
    { label: "K datu", value: formatReportDate(h.asOfDate) },
    { label: "Skupina", value: h.categoryName ?? ALL_GROUPS_LABEL },
    { label: "Zahájení", value: formatReportMoment(h.startedAt) },
    { label: "Ukončení", value: formatReportMoment(h.endedAt) },
    { label: "Způsob zjištění", value: h.method },
    { label: "Osoba odpovědná za zjištění skutečného stavu", value: h.responsibleName },
    { label: "Osoba odpovědná za provedení inventarizace", value: h.managerName },
  ];
}

/** Součty jako dvojice popisek–hodnota: soupis ocenění celkem, protokol rozdíl ocenění. */
export function reportTotalsFields(m: InventoryReportModel): { label: string; value: string; money?: string }[] {
  const t = m.totals;
  const fields: { label: string; value: string; money?: string }[] = [{ label: "Počet položek", value: String(t.count) }];
  if (m.kind === "soupis") {
    fields.push({ label: "Ocenění celkem", value: formatMoneyCzk(t.valueTotal), money: t.valueTotal });
  } else {
    fields.push({ label: "Rozdíl ocenění celkem", value: formatMoneyCzk(t.differenceValue), money: t.differenceValue });
  }
  fields.push({ label: "Bez ocenění (počet položek)", value: String(t.withoutPrice) });
  return fields;
}

/** „Odevzdal: …“ / „Schválil: …“ z evidence; bez záznamu null. */
export function stampLine(label: "Odevzdal" | "Schválil", stamp: InventoryReportModel["header"]["submitted"]): string | null {
  if (!stamp) return null;
  return `${label}: ${stamp.name ?? "—"} ${formatReportMoment(stamp.at)}`;
}
