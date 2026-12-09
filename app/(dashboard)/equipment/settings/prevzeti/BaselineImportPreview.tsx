"use client";

import Link from "next/link";
import { BASELINE_ACTIONS, type BaselineAction, type BaselinePlanRow, type BaselineTotals } from "@/lib/equipment/baseline-import/types";
import {
  BASELINE_ACTION_LABELS,
  BASELINE_STATES,
  BASELINE_STATE_LABELS,
  baselineRowReason,
  type BaselineCounts,
} from "@/lib/equipment/baseline-import/ui";
import { formatPrice } from "../ceny/PriceImportPreview";

/** Víc řádků se v tabulce Konflikty / Provede se částečně / K rozhodnutí nevykreslí — stránka musí zůstat svižná. */
export const ROWS_TABLE_LIMIT = 1000;

const num = "whitespace-nowrap px-3 py-1.5 text-right tabular-nums";

/** Souhrn po akcích × stavy se zaškrtáváním akcí k provedení. */
export function ActionSummaryTable({
  counts,
  selected,
  disabled,
  onToggle,
}: {
  counts: BaselineCounts;
  selected: ReadonlySet<BaselineAction>;
  disabled: boolean;
  onToggle: (action: BaselineAction) => void;
}) {
  const actions = BASELINE_ACTIONS.filter((a) => BASELINE_STATES.some((s) => (counts[a]?.[s] ?? 0) > 0));
  const total = (a: BaselineAction) => BASELINE_STATES.reduce((sum, s) => sum + (counts[a]?.[s] ?? 0), 0);
  const column = (s: (typeof BASELINE_STATES)[number]) => actions.reduce((sum, a) => sum + (counts[a]?.[s] ?? 0), 0);

  if (!actions.length) return <p className="text-sm text-muted-foreground">Soubor neobsahuje žádný řádek k převzetí.</p>;

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[40rem] text-sm">
        <caption className="sr-only">Souhrn po akcích</caption>
        <thead className="whitespace-nowrap bg-muted text-left">
          <tr>
            <th className="w-12 px-3 py-2">
              <span className="sr-only">Provést</span>
            </th>
            <th className="px-3 py-2">Akce</th>
            {BASELINE_STATES.map((s) => (
              <th key={s} className="px-3 py-2 text-right">
                {BASELINE_STATE_LABELS[s]}
              </th>
            ))}
            <th className="px-3 py-2 text-right">Celkem</th>
          </tr>
        </thead>
        <tbody>
          {actions.map((a) => {
            const canApply = (counts[a]?.apply ?? 0) > 0;
            return (
              <tr key={a} className="border-t border-border">
                <td className="px-3 py-1.5">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={canApply && selected.has(a)}
                    disabled={disabled || !canApply}
                    onChange={() => onToggle(a)}
                    aria-label={`Provést: ${BASELINE_ACTION_LABELS[a]}`}
                  />
                </td>
                <td className="px-3 py-1.5 font-medium">{BASELINE_ACTION_LABELS[a]}</td>
                {BASELINE_STATES.map((s) => {
                  const n = counts[a]?.[s] ?? 0;
                  return (
                    <td key={s} className={`${num} ${n ? "" : "text-muted-foreground"}`}>
                      {n}
                    </td>
                  );
                })}
                <td className={`${num} font-medium`}>{total(a)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t-2 border-border font-semibold">
          <tr>
            <td />
            <td className="px-3 py-1.5">Celkem</td>
            {BASELINE_STATES.map((s) => (
              <td key={s} className={num}>
                {column(s)}
              </td>
            ))}
            <td className={num}>{actions.reduce((sum, a) => sum + total(a), 0)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * Kontrolní součty (drobný majetek, účet 501700) — počty a hodnoty v Kč. `afterApply` = součty
 * po provedení nad skutečným stavem aplikace (bez simulace), jinak náhled.
 */
export function TotalsTable({
  totals,
  caption = "Kontrolní součty",
  afterApply = false,
}: {
  totals: BaselineTotals;
  caption?: string;
  afterApply?: boolean;
}) {
  const lines: { label: string; note: string; count: number | null; value: string | null }[] = [
    {
      label: "Referenční stav",
      note: "drobný majetek s cenou v balíčku (doplnění a založení)",
      count: totals.referenceCount,
      value: totals.referenceValue,
    },
    {
      label: "Po provedení",
      note: afterApply
        ? "aktivní drobný majetek v aplikaci teď — skutečný stav po zápisu"
        : "aktivní drobný majetek v aplikaci po provedení všech řádků Provede se",
      count: totals.afterCount,
      value: totals.afterValue,
    },
    {
      label: "Rozdíl z inventury",
      note: afterApply ? "zapsané opravy kusů × cena za kus" : "opravy kusů (k provedení i už provedené) × cena za kus",
      count: null,
      value: totals.inventoryDifference,
    },
    { label: "Nové bez ceny", note: "zakládané položky bez ceny", count: totals.unpricedNew, value: null },
    {
      label: "Mimo balíček",
      note: "aktivní drobný majetek, o kterém balíček nemluví",
      count: totals.outsidePackageCount,
      value: totals.outsidePackageValue,
    },
  ];
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="whitespace-nowrap bg-muted text-left">
          <tr>
            <th className="px-3 py-2">{caption}</th>
            <th className="px-3 py-2 text-right">Položek</th>
            <th className="px-3 py-2 text-right">Hodnota</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.label} className="border-t border-border">
              <td className="px-3 py-1.5">
                <span className="font-medium">{l.label}</span>
                <span className="block text-xs text-muted-foreground">{l.note}</span>
              </td>
              <td className={num}>{l.count ?? "—"}</td>
              <td className={`${num} font-medium`}>{l.value == null ? "—" : formatPrice(l.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tabulka řádků bez výběru (Konflikty, Provede se částečně, K rozhodnutí): řádek, inv. číslo, název, akce, důvod. */
export function PlanRowsTable({ rows, caption }: { rows: BaselinePlanRow[]; caption: string }) {
  const shown = rows.length > ROWS_TABLE_LIMIT ? rows.slice(0, ROWS_TABLE_LIMIT) : rows;
  return (
    <>
      <div className="max-h-[28rem] overflow-auto rounded-lg border border-border">
        <table className="w-full min-w-[44rem] text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 whitespace-nowrap bg-muted text-left">
            <tr>
              <th className="px-3 py-2 text-right">Řádek</th>
              <th className="px-3 py-2">Inv. číslo</th>
              <th className="px-3 py-2">Název</th>
              <th className="px-3 py-2">Akce</th>
              <th className="px-3 py-2">Důvod</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.rowNumber} className="border-t border-border align-top">
                <td className={num}>{r.rowNumber}</td>
                <td className="whitespace-nowrap px-3 py-1.5 font-mono">
                  {r.assetTag && r.itemId != null ? (
                    <Link href={`/equipment/${r.itemId}`} className="text-primary hover:underline">
                      {r.assetTag}
                    </Link>
                  ) : (
                    (r.assetTag ?? "—")
                  )}
                </td>
                <td className="px-3 py-1.5">{r.name ?? "—"}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{BASELINE_ACTION_LABELS[r.action]}</td>
                <td className="px-3 py-1.5">{baselineRowReason(r) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length < rows.length ? (
        <p className="text-sm text-muted-foreground">
          Zobrazeno prvních {shown.length} z {rows.length} řádků. Ostatní najdete v souboru podle čísla řádku.
        </p>
      ) : null}
    </>
  );
}
