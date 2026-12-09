/**
 * Převzetí stavu — čisté pomocné funkce stránky Nastavení → Převzetí stavu (bez importů z DB,
 * smí do klientských komponent): české názvy akcí a stavů, výběr řádků k provedení podle akcí
 * a řádky „neprovedeno“ ke stažení.
 */

import {
  BASELINE_ACTIONS,
  type BaselineAction,
  type BaselinePlanRow,
  type BaselineRowState,
  type BaselineTotals,
} from "./types";

export const BASELINE_ACTION_LABELS: Record<BaselineAction, string> = {
  doplnit: "Doplnění údajů",
  umistit: "První umístění",
  presunout: "Přesun",
  kusy: "Oprava kusů",
  vyradit: "Vyřazení",
  zalozit: "Založení",
  rozhodnout: "K rozhodnutí",
};

export const BASELINE_STATES = ["apply", "unchanged", "conflict", "decide"] as const satisfies readonly BaselineRowState[];

export const BASELINE_STATE_LABELS: Record<BaselineRowState, string> = {
  apply: "Provede se",
  unchanged: "Beze změny",
  conflict: "Konflikt",
  decide: "K rozhodnutí",
};

export type BaselineCounts = Record<BaselineAction, Record<BaselineRowState, number>>;
export type BaselineRowNote = { rowNumber: number; reason: string };

/** Odpověď `POST /api/equipment/baseline-import` s `mode=preview`. */
export type BaselinePreviewResponse = {
  fileName: string;
  counts: BaselineCounts;
  totals: BaselineTotals;
  /** Jen stavy apply / conflict / decide — „Beze změny“ je jen v počtech. */
  rows: BaselinePlanRow[];
  errors: { rowNumber: number; error: string }[];
  inventoryInProgress?: boolean;
};

/** Odpověď `POST /api/equipment/baseline-import` s `mode=apply`. */
export type BaselineApplyResponse = {
  applied: number;
  skipped: BaselineRowNote[];
  partial: BaselineRowNote[];
  failedBatch: number | null;
  totals: BaselineTotals | null;
};

/** Výchozí výběr: všechny akce, které mají aspoň jeden řádek „Provede se“. */
export function defaultSelectedActions(counts: BaselineCounts): Set<BaselineAction> {
  return new Set(BASELINE_ACTIONS.filter((a) => (counts[a]?.apply ?? 0) > 0));
}

/** Čísla řádků k provedení: řádky „Provede se“ vybraných akcí, vzestupně. */
export function selectedRowNumbers(rows: BaselinePlanRow[], actions: ReadonlySet<BaselineAction>): number[] {
  return rows
    .filter((r) => r.state === "apply" && actions.has(r.action))
    .map((r) => r.rowNumber)
    .sort((a, b) => a - b);
}

/**
 * Řádky Provede se, které se provedou jen částečně: doplní prázdná pole, ale jiné pole má
 * v aplikaci jinou hodnotu, která zůstane. Náhled je musí ukázat ještě před zápisem.
 */
export function partiallyApplicableRows(rows: BaselinePlanRow[]): BaselinePlanRow[] {
  return rows.filter((r) => r.state === "apply" && r.conflicts.length > 0);
}

/** Hláška stránky: hlavní text a volitelný druhý řádek. */
export type BaselineNotice = { tone: "success" | "warning" | "info" | "error"; text: string; detail?: string };

/**
 * Nový náhled po provedení se nenačetl: hláška o výsledku provedení zůstane (je pravdivá
 * a uživatel ji potřebuje) a chyba náhledu se přidá jako druhý řádek; úspěch se tím mění na varování.
 */
export function appendPreviewFailure(message: BaselineNotice | null, previewError: string): BaselineNotice {
  if (!message) return { tone: "error", text: previewError };
  return {
    tone: message.tone === "error" ? "error" : "warning",
    text: message.text,
    detail: `Nový náhled se nepodařilo načíst: ${previewError}`,
  };
}

/** Důvod u řádku Konflikt / K rozhodnutí / Provede se částečně: konflikty z plánu, jinak důvod či poznámka z balíčku. */
export function baselineRowReason(row: Pick<BaselinePlanRow, "conflicts" | "reason" | "note">): string {
  if (row.conflicts.length) return row.conflicts.join("; ");
  return row.reason?.trim() || row.note?.trim() || "";
}

export type NotAppliedRow = { rowNumber: number; action: string; assetTag: string; name: string; reason: string };

/**
 * Řádky ke stažení po provedení: přeskočené + částečně provedené, seřazené podle řádku.
 * Akci, inv. číslo a název doplní z řádků náhledu, ze kterého se provádělo.
 */
export function notAppliedRows(
  result: Pick<BaselineApplyResponse, "skipped" | "partial">,
  previewRows: BaselinePlanRow[]
): NotAppliedRow[] {
  const byRow = new Map(previewRows.map((r) => [r.rowNumber, r]));
  return [...result.skipped, ...result.partial]
    .map(({ rowNumber, reason }) => {
      const row = byRow.get(rowNumber);
      return {
        rowNumber,
        action: row ? BASELINE_ACTION_LABELS[row.action] : "",
        assetTag: row?.assetTag ?? "",
        name: row?.name ?? "",
        reason,
      };
    })
    .sort((a, b) => a.rowNumber - b.rowNumber);
}

export const NOT_APPLIED_HEADER = ["Řádek", "Akce", "Inv. číslo", "Název", "Důvod"] as const;

/** Data listu ke stažení (hlavička + řádky) pro `XLSX.utils.aoa_to_sheet`. */
export function notAppliedSheetData(rows: NotAppliedRow[]): (string | number)[][] {
  return [[...NOT_APPLIED_HEADER], ...rows.map((r) => [r.rowNumber, r.action, r.assetTag, r.name, r.reason])];
}

/** Název staženého souboru podle nahraného balíčku: `<název>-neprovedene.xlsx`. */
export function notAppliedFileName(sourceFileName: string): string {
  const base = sourceFileName.replace(/\.xlsx$/i, "").trim() || "prevzeti-stavu";
  return `${base}-neprovedene.xlsx`;
}
