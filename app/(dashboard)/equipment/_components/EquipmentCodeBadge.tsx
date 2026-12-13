"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

/** Malé ikonové tlačítko kopírování (linka, bez stínu); fokus kreslí téma. */
const COPY_BUTTON =
  "inline-flex cursor-pointer items-center justify-center rounded-[var(--mj-radius-sm)] border border-[color:var(--mj-line)] " +
  "bg-[var(--mj-surface-raised)] p-1.5 text-[var(--mj-ink-muted)] hover:bg-[var(--mj-surface-sunken)] hover:text-[var(--mj-ink)]";

type EquipmentCodeBadgeProps = {
  primaryLabel: string;
  primaryCode: string;
  secondaryLabel?: string;
  secondaryCode?: string | null;
  qrSrc?: string | null;
  hint?: string;
};

export function EquipmentCodeBadge({
  primaryLabel,
  primaryCode,
  secondaryLabel = "QR kód",
  secondaryCode,
  qrSrc,
  hint = "Tento kód zadejte ručně, pokud nelze skenovat.",
}: EquipmentCodeBadgeProps) {
  const [copied, setCopied] = useState<"primary" | "secondary" | null>(null);

  const copy = async (value: string, which: "primary" | "secondary") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-4 text-center text-[var(--mj-ink)]">
      {qrSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qrSrc} alt="QR kód" className="mx-auto h-40 w-40" />
      ) : null}

      <p className="m-0 mt-3 text-[12px] leading-4 font-bold tracking-[0.04em] uppercase text-[var(--mj-ink-muted)]">
        {primaryLabel}
      </p>
      <div className="mt-1 flex items-center justify-center gap-2">
        <p className="m-0 font-mono text-xl font-semibold tracking-wide text-[var(--mj-ink)] [overflow-wrap:anywhere]">
          {primaryCode}
        </p>
        <button
          type="button"
          title="Kopírovat"
          aria-label="Kopírovat"
          onClick={() => void copy(primaryCode, "primary")}
          className={COPY_BUTTON}
        >
          {copied === "primary" ? (
            <Check className="h-4 w-4 text-[var(--mj-success)]" aria-hidden />
          ) : (
            <Copy className="h-4 w-4" aria-hidden />
          )}
        </button>
      </div>

      {secondaryCode ? (
        <div className="mt-3 border-t border-[color:var(--mj-line)] pt-3">
          <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">{secondaryLabel}</p>
          <div className="mt-0.5 flex items-center justify-center gap-2">
            <p className="m-0 font-mono text-sm text-[var(--mj-ink)] [overflow-wrap:anywhere]">{secondaryCode}</p>
            <button
              type="button"
              title="Kopírovat"
              aria-label="Kopírovat"
              onClick={() => void copy(secondaryCode, "secondary")}
              className={COPY_BUTTON}
            >
              {copied === "secondary" ? (
                <Check className="h-3.5 w-3.5 text-[var(--mj-success)]" aria-hidden />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden />
              )}
            </button>
          </div>
        </div>
      ) : null}

      {hint ? <p className="m-0 mt-3 text-[12px] leading-4 text-[var(--mj-ink-muted)]">{hint}</p> : null}
    </div>
  );
}

/** Jednotné texty pro ruční zadání kódu napříč modulem (inventura, přesun: jen položky). */
export const EQUIPMENT_MANUAL_CODE_PLACEHOLDER = "Nebo zadejte inventární číslo";

export const EQUIPMENT_MANUAL_CODE_HINT =
  "Bez skeneru zadejte inventární číslo nebo číslo pod QR kódem štítku.";

/** Skener přijímá i kód místnosti. */
export const EQUIPMENT_MANUAL_CODE_PLACEHOLDER_WITH_ROOM = "Nebo zadejte inventární číslo / kód místnosti";

export const EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM =
  "Bez skeneru zadejte inventární číslo, číslo pod QR kódem štítku nebo kód místnosti.";
