"use client";

import Link from "next/link";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import { Field, Textarea } from "../../_components/ui/Field";
import { InlineError } from "../../inventura/[id]/FieldUi";
import type { CampaignGroup } from "./CampaignGroupRow";

export const RETURN_NOTE_MAX = 500;

/** Chyba akce v dialogu (ikona + text v `--mj-danger`, `role="alert"`). */
function DialogError({ text }: { text: string }) {
  return <InlineError text={text} className="mt-3" />;
}

// Hover jen zesílí podtržení: barva zůstává --mj-primary-text (tmavší --mj-primary-hover má v tmavém režimu kontrast ~2,2 : 1).
const LINK = "font-bold text-[var(--mj-primary-text)] underline underline-offset-2 hover:decoration-2";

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
            <Link href={`/equipment/inventura/${group.id}`} className={LINK}>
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
      {/* Field sady: chyba u pole má id return-note-error (aria-invalid a aria-describedby na poli jako dřív),
          počítadlo znaků je nápověda pod polem. */}
      <Field
        className="mt-3"
        label="Co je potřeba doplnit"
        htmlFor="return-note"
        hint={`${note.trim().length} / ${RETURN_NOTE_MAX} znaků`}
        error={noteError}
      >
        <Textarea
          id="return-note"
          rows={3}
          maxLength={RETURN_NOTE_MAX}
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
        />
      </Field>
      <DialogError text={error} />
    </EquipmentDialog>
  );
}
