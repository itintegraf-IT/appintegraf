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
import { cn } from "@/lib/utils";
import { Table, TBody, TD, TH, THead, TR } from "../../_components/ui/Table";
import { CHECKBOX, MUTED_TEXT, TEXT_LINK } from "../_components/SettingsShell";
import { formatPrice } from "../ceny/PriceImportPreview";

/** Víc řádků se v tabulce Konflikty / Provede se částečně / K rozhodnutí nevykreslí — stránka musí zůstat svižná. */
export const ROWS_TABLE_LIMIT = 1000;

/*
 * Vzhled (Task 15): tabulky sady (`dense`), čísla vpravo s `tabular-nums`. Výpočty, sloupce, texty a zaškrtávání
 * beze změny (hlídá prevzeti-ui.test.tsx proti stavu před redesignem).
 */
const num = "whitespace-nowrap";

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

  if (!actions.length) return <p className={MUTED_TEXT}>Soubor neobsahuje žádný řádek k převzetí.</p>;

  return (
    <Table dense className="min-w-[40rem]">
      <caption className="sr-only">Souhrn po akcích</caption>
      <THead>
        <tr>
          <TH className="w-12">
            <span className="sr-only">Provést</span>
          </TH>
          <TH>Akce</TH>
          {BASELINE_STATES.map((s) => (
            <TH key={s} numeric>
              {BASELINE_STATE_LABELS[s]}
            </TH>
          ))}
          <TH numeric>Celkem</TH>
        </tr>
      </THead>
      <TBody>
        {actions.map((a) => {
          const canApply = (counts[a]?.apply ?? 0) > 0;
          return (
            <TR key={a}>
              <TD>
                <input
                  type="checkbox"
                  className={CHECKBOX}
                  checked={canApply && selected.has(a)}
                  disabled={disabled || !canApply}
                  onChange={() => onToggle(a)}
                  aria-label={`Provést: ${BASELINE_ACTION_LABELS[a]}`}
                />
              </TD>
              <TD className="font-bold">{BASELINE_ACTION_LABELS[a]}</TD>
              {BASELINE_STATES.map((s) => {
                const n = counts[a]?.[s] ?? 0;
                return (
                  <TD key={s} numeric className={cn(num, !n && "text-[var(--mj-ink-muted)]")}>
                    {n}
                  </TD>
                );
              })}
              <TD numeric className={cn(num, "font-bold")}>
                {total(a)}
              </TD>
            </TR>
          );
        })}
      </TBody>
      <tfoot className="font-bold">
        <tr>
          <TD dense className="border-t-2 border-b-0 border-t-[color:var(--mj-line-strong)]" />
          <TD dense className="border-t-2 border-b-0 border-t-[color:var(--mj-line-strong)]">
            Celkem
          </TD>
          {BASELINE_STATES.map((s) => (
            <TD key={s} dense numeric className={cn(num, "border-t-2 border-b-0 border-t-[color:var(--mj-line-strong)]")}>
              {column(s)}
            </TD>
          ))}
          <TD dense numeric className={cn(num, "border-t-2 border-b-0 border-t-[color:var(--mj-line-strong)]")}>
            {actions.reduce((sum, a) => sum + total(a), 0)}
          </TD>
        </tr>
      </tfoot>
    </Table>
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
    <Table dense className="min-w-[36rem]">
      <caption className="sr-only">{caption}</caption>
      <THead>
        <tr>
          <TH>{caption}</TH>
          <TH numeric>Položek</TH>
          <TH numeric>Hodnota</TH>
        </tr>
      </THead>
      <TBody>
        {lines.map((l) => (
          <TR key={l.label}>
            <TD>
              <span className="font-bold">{l.label}</span>
              <span className="block text-[12px] leading-4 text-[var(--mj-ink-muted)]">{l.note}</span>
            </TD>
            <TD numeric className={num}>
              {l.count ?? "—"}
            </TD>
            <TD numeric className={cn(num, "font-bold")}>
              {l.value == null ? "—" : formatPrice(l.value)}
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

/** Tabulka řádků bez výběru (Konflikty, Provede se částečně, K rozhodnutí): řádek, inv. číslo, název, akce, důvod. */
export function PlanRowsTable({ rows, caption }: { rows: BaselinePlanRow[]; caption: string }) {
  const shown = rows.length > ROWS_TABLE_LIMIT ? rows.slice(0, ROWS_TABLE_LIMIT) : rows;
  return (
    <>
      <Table dense wrapClassName="max-h-[28rem] overflow-auto" className="min-w-[44rem]">
        <caption className="sr-only">{caption}</caption>
        <THead>
          <tr>
            <TH numeric>Řádek</TH>
            <TH>Inv. číslo</TH>
            <TH>Název</TH>
            <TH>Akce</TH>
            <TH>Důvod</TH>
          </tr>
        </THead>
        <TBody>
          {shown.map((r) => (
            <TR key={r.rowNumber}>
              <TD numeric className={cn(num, "align-top")}>
                {r.rowNumber}
              </TD>
              <TD className="whitespace-nowrap align-top font-mono">
                {r.assetTag && r.itemId != null ? (
                  <Link href={`/equipment/${r.itemId}`} className={TEXT_LINK}>
                    {r.assetTag}
                  </Link>
                ) : (
                  (r.assetTag ?? "—")
                )}
              </TD>
              <TD className="align-top">{r.name ?? "—"}</TD>
              <TD className="whitespace-nowrap align-top">{BASELINE_ACTION_LABELS[r.action]}</TD>
              <TD className="align-top">{baselineRowReason(r) || "—"}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      {shown.length < rows.length ? (
        <p className={MUTED_TEXT}>
          Zobrazeno prvních {shown.length} z {rows.length} řádků. Ostatní najdete v souboru podle čísla řádku.
        </p>
      ) : null}
    </>
  );
}
