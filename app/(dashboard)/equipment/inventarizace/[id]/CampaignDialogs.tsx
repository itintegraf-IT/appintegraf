"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import type { CampaignGroup } from "./CampaignGroupRow";

export const RETURN_NOTE_MAX = 500;

const errorClass = "mt-3 flex items-start gap-2 text-sm font-medium text-primary dark:text-destructive";

function DialogError({ text, id }: { text: string; id?: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className={errorClass}>
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** Potvrzení spuštění inventarizace. */
export function StartDialog({
  open,
  name,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  name: string;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <EquipmentDialog
      open={open}
      title={`Spustit inventarizaci „${name}“?`}
      confirmLabel="Spustit"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        Každá aktivní skupina s majetkem dostane vlastní inventuru přidělenou své zodpovědné osobě. Do inventur se
        uloží očekávaný stav (místnost a množství každé položky) v tuto chvíli.
      </p>
      <p className="mt-2">Spuštění nelze vrátit. U velké evidence může trvat i desítky sekund.</p>
      <DialogError text={error} />
    </EquipmentDialog>
  );
}

/** Potvrzení uzavření inventarizace (všechny inventury skupin jsou schválené). */
export function CloseDialog({
  open,
  name,
  groups,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  name: string;
  groups: number;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <EquipmentDialog
      open={open}
      title={`Uzavřít inventarizaci „${name}“?`}
      destructive
      confirmLabel="Uzavřít inventarizaci"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>Všechny inventury skupin ({groups}) jsou schválené. Uzavřením se inventarizace ukončí a nelze ji vrátit.</p>
      <DialogError text={error} />
    </EquipmentDialog>
  );
}

/** Potvrzení schválení inventury skupiny — uzamkne ji a zmrazí snímek pro soupis. */
export function ApproveDialog({
  group,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  group: CampaignGroup | null;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <EquipmentDialog
      open={group !== null}
      title={`Schválit inventuru „${group?.categoryName ?? ""}“?`}
      destructive
      confirmLabel="Schválit"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {group ? (
        <>
          <p>
            Nalezeno {group.found} z {group.expected}, rozdíly: {group.differences}.{" "}
            <Link href={`/equipment/inventura/${group.id}`} className="text-primary underline">
              Zkontrolovat rozdíly a vysvětlení
            </Link>
          </p>
          <p className="mt-2">
            Schválením se inventura uzamkne a do soupisu se zmrazí její aktuální stav. Potom už v ní nepůjde nic
            změnit ani skenovat.
          </p>
        </>
      ) : null}
      <DialogError text={error} />
    </EquipmentDialog>
  );
}

/** Vrácení inventury skupiny k doplnění — s povinnou poznámkou pro zodpovědnou osobu. */
export function ReturnDialog({
  group,
  note,
  onNoteChange,
  busy,
  error,
  noteError,
  onConfirm,
  onCancel,
}: {
  group: CampaignGroup | null;
  note: string;
  onNoteChange: (note: string) => void;
  busy: boolean;
  error: string;
  /** Chyba u pole poznámky (server vrací `field: "note"`). */
  noteError: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <EquipmentDialog
      open={group !== null}
      title={`Vrátit inventuru „${group?.categoryName ?? ""}“ k doplnění?`}
      confirmLabel="Vrátit k doplnění"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        Inventura se vrátí do stavu Probíhá a zodpovědná osoba{group?.responsibleName ? ` (${group.responsibleName})` : ""}{" "}
        dostane upozornění s vaší poznámkou.
      </p>
      <label htmlFor="return-note" className="mt-3 block font-medium text-foreground">
        Co je potřeba doplnit
      </label>
      <textarea
        id="return-note"
        rows={3}
        maxLength={RETURN_NOTE_MAX}
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        aria-invalid={noteError ? true : undefined}
        aria-describedby={noteError ? "return-note-error" : undefined}
        className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
      />
      <p className="mt-1 text-xs">
        {note.trim().length} / {RETURN_NOTE_MAX} znaků
      </p>
      <DialogError id="return-note-error" text={noteError} />
      <DialogError text={error} />
    </EquipmentDialog>
  );
}
