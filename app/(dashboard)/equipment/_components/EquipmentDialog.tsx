"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

import { cn } from "@/lib/utils";

import { Button } from "./ui/Button";

/** Dotykový cíl tlačítek: 44 px na telefonu a v terénu na každé šířce (předek s variantou terénu). */
export const DIALOG_TOUCH = "max-sm:h-11 [[data-module-variant=teren]_&]:h-11";

type Props = {
  open: boolean;
  title: string;
  children?: ReactNode;
  /** Bez potvrzovacího tlačítka zůstane jen zavírací (např. vysvětlení, proč akce nejde). */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Nevratná akce — titulek dostane výstražnou ikonu. */
  destructive?: boolean;
  busy?: boolean;
  onConfirm?: () => void;
  onCancel: () => void;
};

/**
 * Potvrzovací dialog modulu Majetek. Nativní `<dialog>` + `showModal()`
 * zajistí zachycení fokusu a zavření klávesou Escape. `m-auto` vrací
 * centrování, které reset stylů Tailwindu (margin: 0) jinak zruší.
 *
 * Vzhled sady: karta 8 px s linkou a `--mj-shadow-pop` (plovoucí vrstva), tlačítka `Button`.
 * Dialog je v DOM uvnitř obalu modulu, takže proměnné `--mj-*` platí i v top layer (tmavý režim,
 * v terénu modrá hlavní akce). Nevratná akce (`destructive`) má výstražnou ikonu a potvrzení
 * ve variantě `danger`.
 */
export function EquipmentDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Zrušit",
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      // Prohlížeč může dialog zavřít i sám (např. tlačítko Zpět na Androidu) — srovnat stav.
      onClose={() => {
        if (open) onCancel();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto p-6",
        "rounded-[var(--mj-radius-lg)] border border-solid border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] text-[var(--mj-ink)]",
        "shadow-[var(--mj-shadow-pop)]",
        // ::backdrop nedědí proměnné ve všech prohlížečích: pevná barva (ink #231F20 / 45 %), stejná světle i tmavě
        "backdrop:bg-[rgba(35,31,32,0.45)]",
      )}
    >
      <h2
        id={titleId}
        className="m-0 flex items-start gap-2 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]"
      >
        {destructive ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--mj-danger)]" aria-hidden />
        ) : null}
        {title}
      </h2>
      <div className="mt-3 text-[14px] leading-5 text-[var(--mj-ink-muted)]">{children}</div>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {/* na telefonu dotykový cíl 44 px jako dřív, od sm velikost md sady; v terénu (data-module-variant="teren",
            Sken, panely inventury) 44 px na každé šířce, protože terén se ovládá i z tabletu */}
        <Button onClick={onCancel} disabled={busy} className={DIALOG_TOUCH}>
          {cancelLabel}
        </Button>
        {confirmLabel && onConfirm ? (
          <Button
            variant={destructive ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={busy}
            aria-busy={busy || undefined}
            className={DIALOG_TOUCH}
          >
            {busy ? "Pracuji…" : confirmLabel}
          </Button>
        ) : null}
      </div>
    </dialog>
  );
}
