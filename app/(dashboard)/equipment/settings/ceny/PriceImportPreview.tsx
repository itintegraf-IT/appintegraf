"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Table, TBody, TD, TH, THead, TR } from "../../_components/ui/Table";
import { CHECKBOX, TEXT_LINK } from "../_components/SettingsShell";

/*
 * Vzhled (Task 15): tabulka sady (`dense`, hlavička se lepí při posunu v rámečku 28 rem), skupiny jako
 * sbalitelné karty s linkou. Texty, sloupce, formát cen a dat beze změny (hlídá prevzeti/prevzeti-ui.test.tsx).
 */

export type PreviewRow = {
  itemId: number;
  assetTag: string;
  itemName: string;
  oldPrice: string | null;
  newPrice: string;
  oldDate: string | null;
  newDate: string | null;
  conflict: boolean;
  overThreshold: boolean;
  rowNumber: number;
};

export type PreviewData = {
  fileName: string;
  columns: { assetTag: string; price: string; purchaseDate: string | null } | null;
  matched: PreviewRow[];
  unmatched: string[];
  duplicates: string[];
  ambiguous: string[];
  errors: { rowNumber: number; error: string; assetTag: string | null }[];
  unchangedCount: number;
};

const priceFormat = new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatPrice(value: string | null): string {
  return value == null ? "—" : `${priceFormat.format(Number(value))} Kč`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${Number(d)}. ${Number(m)}. ${y}`;
}

export function OverThresholdNote() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-bold">
      <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--mj-warning)]" aria-hidden />
      Nad 80 000 Kč
    </span>
  );
}

/** Tabulka řádků k zápisu se zaškrtávátky (Spárováno / Konflikt). */
export function PlanTable({
  rows,
  checked,
  disabled,
  onToggle,
  onToggleAll,
  caption,
}: {
  rows: PreviewRow[];
  checked: Set<number>;
  disabled: boolean;
  onToggle: (id: number) => void;
  onToggleAll: (ids: number[], on: boolean) => void;
  caption: string;
}) {
  const ids = rows.map((r) => r.itemId);
  const allOn = ids.length > 0 && ids.every((id) => checked.has(id));
  return (
    <Table dense wrapClassName="max-h-[28rem] overflow-auto" className="min-w-[44rem]">
      <caption className="sr-only">{caption}</caption>
      <THead>
        <tr>
          <TH>
            <input
              type="checkbox"
              className={CHECKBOX}
              checked={allOn}
              disabled={disabled}
              onChange={() => onToggleAll(ids, !allOn)}
              aria-label={`Vybrat vše: ${caption}`}
            />
          </TH>
          <TH>Inv. č.</TH>
          <TH>Název</TH>
          <TH numeric>Cena teď</TH>
          <TH numeric>Cena z Gen</TH>
          <TH>Datum pořízení</TH>
          <TH>Upozornění</TH>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.itemId}>
            <TD>
              <input
                type="checkbox"
                className={CHECKBOX}
                checked={checked.has(r.itemId)}
                disabled={disabled}
                onChange={() => onToggle(r.itemId)}
                aria-label={`Zapsat cenu ${r.assetTag}`}
              />
            </TD>
            <TD className="font-mono">
              <Link href={`/equipment/${r.itemId}`} className={TEXT_LINK}>
                {r.assetTag}
              </Link>
            </TD>
            <TD>{r.itemName}</TD>
            <TD numeric className="whitespace-nowrap text-[var(--mj-ink-muted)]">
              {formatPrice(r.oldPrice)}
            </TD>
            <TD numeric className="whitespace-nowrap font-bold">
              {formatPrice(r.newPrice)}
            </TD>
            <TD className="whitespace-nowrap tabular-nums">
              {r.newDate === r.oldDate ? (
                formatDate(r.newDate)
              ) : (
                <>
                  <span className="text-[var(--mj-ink-muted)]">{formatDate(r.oldDate)}</span> → {formatDate(r.newDate)}
                </>
              )}
            </TD>
            <TD>{r.overThreshold ? <OverThresholdNote /> : null}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

/** Sbalitelná skupina bez výběru (nespárováno, duplicity, chyby). */
export function InfoGroup({ title, count, note, children }: { title: string; count: number; note?: string; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] text-[var(--mj-ink)]">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-3 text-[14px] leading-5">
        <span className="font-bold">{title}</span>
        {note ? <span className="text-[var(--mj-ink-muted)]">· {note}</span> : null}
        <span className="ml-auto font-bold tabular-nums">{count}</span>
      </summary>
      <div className="max-h-60 overflow-y-auto border-t border-[color:var(--mj-line)] px-3 py-2 text-[14px] leading-5">
        {children}
      </div>
    </details>
  );
}

export function TagList({ tags }: { tags: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 font-mono">
      {tags.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}
