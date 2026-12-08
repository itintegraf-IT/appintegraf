"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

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
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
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
    <div className="max-h-[28rem] overflow-auto rounded-lg border border-border">
      <table className="w-full min-w-[44rem] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 whitespace-nowrap bg-muted text-left">
          <tr>
            <th className="px-3 py-2">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={allOn}
                disabled={disabled}
                onChange={() => onToggleAll(ids, !allOn)}
                aria-label={`Vybrat vše: ${caption}`}
              />
            </th>
            <th className="px-3 py-2">Inv. č.</th>
            <th className="px-3 py-2">Název</th>
            <th className="px-3 py-2 text-right">Cena teď</th>
            <th className="px-3 py-2 text-right">Cena z Gen</th>
            <th className="px-3 py-2">Datum pořízení</th>
            <th className="px-3 py-2">Upozornění</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.itemId} className="border-t border-border">
              <td className="px-3 py-1.5">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={checked.has(r.itemId)}
                  disabled={disabled}
                  onChange={() => onToggle(r.itemId)}
                  aria-label={`Zapsat cenu ${r.assetTag}`}
                />
              </td>
              <td className="px-3 py-1.5 font-mono">
                <Link href={`/equipment/${r.itemId}`} className="text-primary hover:underline">
                  {r.assetTag}
                </Link>
              </td>
              <td className="px-3 py-1.5">{r.itemName}</td>
              <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-muted-foreground">{formatPrice(r.oldPrice)}</td>
              <td className="whitespace-nowrap px-3 py-1.5 text-right font-medium tabular-nums">{formatPrice(r.newPrice)}</td>
              <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">
                {r.newDate === r.oldDate ? (
                  formatDate(r.newDate)
                ) : (
                  <>
                    <span className="text-muted-foreground">{formatDate(r.oldDate)}</span> → {formatDate(r.newDate)}
                  </>
                )}
              </td>
              <td className="px-3 py-1.5">{r.overThreshold ? <OverThresholdNote /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Sbalitelná skupina bez výběru (nespárováno, duplicity, chyby). */
export function InfoGroup({ title, count, note, children }: { title: string; count: number; note?: string; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="rounded-lg border border-border bg-card">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-3 text-sm">
        <span className="font-medium">{title}</span>
        {note ? <span className="text-muted-foreground">· {note}</span> : null}
        <span className="ml-auto font-semibold tabular-nums">{count}</span>
      </summary>
      <div className="max-h-60 overflow-y-auto border-t border-border px-3 py-2 text-sm">{children}</div>
    </details>
  );
}

export function TagList({ tags }: { tags: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 font-mono">
      {tags.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}
