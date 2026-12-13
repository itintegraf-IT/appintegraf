"use client";

import { Archive, Pencil, QrCode, RotateCcw, Trash2 } from "lucide-react";

import { buttonClasses } from "../_components/ui/Button";

type Props = {
  /** Neaktivní místnost má místo Smazat / Deaktivovat akci Obnovit. */
  active: boolean;
  /** Počet položek v místnosti: s položkami se místnost nemaže, jen deaktivuje. */
  itemCount: number;
  onPrintLabel: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onReactivate: () => void;
};

/** Ikonové tlačítko akce (ghost, 32 × 32 px) jako v přehledu evidence; název nese `title` i `aria-label`. */
const ICON_ACTION = buttonClasses({ variant: "ghost", size: "sm" }, "h-8 w-8 px-0 text-[var(--mj-ink-muted)] hover:text-[var(--mj-ink)]");

/**
 * Akce řádku seznamu místností (Tisk štítku, Upravit, Smazat / Deaktivovat, Obnovit).
 * Podmínky a názvy akcí jsou stejné jako před redesignem; vzhled ze sady (ghost tlačítka s ikonou).
 */
export function RoomRowActions({ active, itemCount, onPrintLabel, onEdit, onRemove, onReactivate }: Props) {
  const removeLabel = itemCount > 0 ? "Deaktivovat" : "Smazat";
  return (
    <div className="flex items-center justify-end gap-0.5 whitespace-nowrap">
      <button type="button" className={ICON_ACTION} title="Tisk štítku" aria-label="Tisk štítku" onClick={onPrintLabel}>
        <QrCode className="h-4 w-4" aria-hidden />
      </button>
      <button type="button" className={ICON_ACTION} title="Upravit" aria-label="Upravit" onClick={onEdit}>
        <Pencil className="h-4 w-4" aria-hidden />
      </button>
      {active ? (
        <button type="button" className={ICON_ACTION} title={removeLabel} aria-label={removeLabel} onClick={onRemove}>
          {itemCount > 0 ? <Archive className="h-4 w-4" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
        </button>
      ) : (
        <button type="button" className={ICON_ACTION} title="Obnovit" aria-label="Obnovit" onClick={onReactivate}>
          <RotateCcw className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
