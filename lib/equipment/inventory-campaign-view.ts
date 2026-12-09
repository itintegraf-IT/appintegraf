/**
 * Obrazovky správce inventarizace — čisté funkce pro zobrazení (popisky stavů, akce podle stavu,
 * počitadla, odkazy na soupisy, výklad odpovědi na spuštění). Bez importů z DB (smí do klientských komponent).
 */

import { campaignCloseBlocker } from "@/lib/equipment/inventory-campaign";
import { isCountedLine } from "@/lib/equipment/inventory-field";
import { isDifference } from "@/lib/equipment/inventory-field-view";
import type { StatusTone } from "@/lib/equipment/inventory-status";

type Label = { label: string; tone: StatusTone };

const CAMPAIGN_STATUS: Record<string, Label> = {
  draft: { label: "Připravená", tone: "neutral" },
  active: { label: "Probíhá", tone: "warning" },
  closed: { label: "Uzavřená", tone: "success" },
};

const GROUP_STATUS: Record<string, Label> = {
  in_progress: { label: "Probíhá", tone: "neutral" },
  submitted: { label: "Odevzdaná", tone: "warning" },
  approved: { label: "Schválená", tone: "success" },
};

const UNKNOWN: Label = { label: "Neznámý stav", tone: "neutral" };

/** Stav inventarizace: Připravená · Probíhá · Uzavřená. */
export function campaignStatusLabel(status: string): Label {
  return CAMPAIGN_STATUS[status] ?? UNKNOWN;
}

/** Stav inventury skupiny v inventarizaci: Probíhá · Odevzdaná · Schválená. */
export function groupInventoryStatusLabel(status: string): Label {
  return GROUP_STATUS[status] ?? UNKNOWN;
}

/** Způsob zjištění skutečného stavu. */
export function inventoryMethodLabel(method: string): string {
  return method === "document" ? "Dokladem" : "Fyzicky skenem";
}

/** Schválit / vrátit jde jen odevzdanou inventuru skupiny v probíhající inventarizaci. */
export function groupRowActions(groupStatus: string, campaignStatus: string): { canApprove: boolean; canReturn: boolean } {
  const reviewable = groupStatus === "submitted" && campaignStatus === "active";
  return { canApprove: reviewable, canReturn: reviewable };
}

/**
 * Akce nad inventarizací: spustit jde připravenou, uzavřít probíhající — a to až po schválení
 * všech inventur skupin (`closeBlocker` = důvod, proč tlačítko nejde použít).
 */
export function campaignActions(
  campaignStatus: string,
  groupStatuses: string[]
): { canStart: boolean; canClose: boolean; closeBlocker: string | null } {
  if (campaignStatus === "draft") return { canStart: true, canClose: false, closeBlocker: null };
  if (campaignStatus !== "active") return { canStart: false, canClose: false, closeBlocker: null };
  const closeBlocker = campaignCloseBlocker(groupStatuses);
  return { canStart: false, canClose: closeBlocker === null, closeBlocker };
}

export type CampaignProgress = { total: number; inProgress: number; submitted: number; approved: number };

/** Kolik inventur skupin probíhá, čeká na schválení a je schválených. */
export function campaignProgress(groupStatuses: string[]): CampaignProgress {
  const progress: CampaignProgress = { total: groupStatuses.length, inProgress: 0, submitted: 0, approved: 0 };
  for (const status of groupStatuses) {
    if (status === "in_progress") progress.inProgress++;
    else if (status === "submitted") progress.submitted++;
    else if (status === "approved") progress.approved++;
  }
  return progress;
}

export type CampaignLineCount = {
  line_status: string;
  expected_qty: number | null;
  counted_qty: number | null;
  /** Pro „Zbývá spočítat“ (počítaná položka nalezená bez počtu); bez nich se nepočítá. */
  found_method?: string | null;
  item_quantity?: number;
};

/** Počitadla inventury skupiny: nalezeno z očekávaných a počet rozdílů (stejná pravidla jako záložka Rozdíly). */
export function groupLineCounters(lines: CampaignLineCount[]): { found: number; expected: number; differences: number } {
  let found = 0;
  let expected = 0;
  let differences = 0;
  for (const l of lines) {
    if (l.line_status !== "extra") expected++;
    if (l.line_status === "found" || l.line_status === "unexpected") found++;
    const view = {
      status: l.line_status,
      expectedQty: l.expected_qty,
      countedQty: l.counted_qty,
      foundMethod: l.found_method ?? null,
      isCounted: isCountedLine({ expectedQty: l.expected_qty, itemQuantity: l.item_quantity ?? 1 }),
    };
    if (isDifference(view)) differences++;
  }
  return { found, expected, differences };
}

export type ReportLink = { href: string; label: string };

const REPORT_KINDS = [
  { kind: "soupis", label: "Soupis" },
  { kind: "rozdily", label: "Rozdíly" },
] as const;
const REPORT_FORMATS = [
  { format: "pdf", label: "PDF" },
  { format: "xlsx", label: "XLSX" },
] as const;

/**
 * Odkazy na soupis a protokol rozdílů (PDF + XLSX) za inventuru skupiny nebo souhrnně za inventarizaci.
 * Před schválením jde o náhled (server ho opatří vodoznakem) — popisek to říká.
 */
export function reportLinks(target: "inventory" | "campaign", id: number, approved: boolean): ReportLink[] {
  const base =
    target === "inventory" ? `/api/equipment/inventories/${id}/report` : `/api/equipment/inventory-campaigns/${id}/report`;
  const suffix = approved ? "" : " (náhled)";
  return REPORT_KINDS.flatMap(({ kind, label }) =>
    REPORT_FORMATS.map(({ format, label: formatLabel }) => ({
      href: `${base}?kind=${kind}&format=${format}`,
      label: `${label} ${formatLabel}${suffix}`,
    }))
  );
}

/** Souhrnný soupis je finální, až když jsou schválené všechny inventury skupin. */
export function campaignReportsApproved(groupStatuses: string[]): boolean {
  return groupStatuses.length > 0 && groupStatuses.every((s) => s === "approved");
}

/** Návrh data „k datu“: 31. 12. daného roku ve tvaru pro `<input type="date">`. */
export function defaultAsOfDate(now: Date): string {
  return `${now.getFullYear()}-12-31`;
}

/** „2026-12-31“ → „31. 12. 2026“ (sloupec DATE, bez posunu časového pásma). */
export function formatAsOfDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}` : isoDate;
}

const dateTimeFormat = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Prague",
});

/** Okamžik (zahájení, odevzdání, schválení) v pražském čase; bez hodnoty null. */
export function formatMoment(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dateTimeFormat.format(d);
}

export type StartConflict = {
  error: string;
  /** Skupiny bez zodpovědné osoby (spuštění blokují). */
  blockers: { categoryId: number; name: string }[];
  /** Jiná probíhající inventarizace nebo samostatná inventura skupiny. */
  existingId: number | null;
};

/** Výklad chybové odpovědi spuštění (409 s `blockers` / `existingId`) bez důvěry ve tvar dat. */
export function parseStartConflict(data: unknown, fallbackError: string): StartConflict {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const blockers = Array.isArray(d.blockers)
    ? d.blockers.flatMap((b) => {
        const r = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
        return typeof r.categoryId === "number" && typeof r.name === "string"
          ? [{ categoryId: r.categoryId, name: r.name }]
          : [];
      })
    : [];
  return {
    error: typeof d.error === "string" && d.error ? d.error : fallbackError,
    blockers,
    existingId: typeof d.existingId === "number" ? d.existingId : null,
  };
}
