"use client";

import { useState } from "react";
import { FileCheck2 } from "lucide-react";
import type { FieldViewLine } from "@/lib/equipment/inventory-field-view";
import { cn } from "@/lib/utils";
import { DIALOG_TOUCH } from "../../_components/EquipmentDialog";
import { CHOICE } from "../../_components/FormLayout";
import { Button } from "../../_components/ui/Button";
import { Input, Label } from "../../_components/ui/Field";
import { FieldLineRow, InlineError } from "./FieldUi";

const NOTE_MAX = 255;

/**
 * Inventura dokladem (skupiny bez štítků — auta, budovy, software): místo kamery seznam se zaškrtnutím
 * a pole „Doklad“. Ověřené řádky ukazují doklad.
 *
 * Kancelářská část (běžné téma, prvky sady, variantu terénu nenese). „Ověřit dokladem“ je jediná červená
 * hlavní akce obrazovky inventury dokladem; tlačítka mají na telefonu 44 px (`DIALOG_TOUCH`).
 */
export function DocumentPanel({
  lines,
  readOnly,
  onVerify,
}: {
  lines: FieldViewLine[];
  readOnly: boolean;
  /** Vrací chybu pro uživatele, nebo null při úspěchu. */
  onVerify: (lineIds: number[], note: string) => Promise<{ error: string; field?: string } | null>;
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ error: string; field?: string } | null>(null);

  const sorted = [...lines].sort((a, b) => a.name.localeCompare(b.name, "cs"));
  const unverified = sorted.filter((l) => l.status === "missing");
  // Výběr jen z řádků, které jsou vidět a dosud neověřené (po obnovení dat se nic „neztratí“ potichu).
  const selectedIds = unverified.filter((l) => selected.has(l.id)).map((l) => l.id);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    if (busy) return;
    if (selectedIds.length === 0) {
      setError({ error: "Vyberte položky, které doklad ověřuje.", field: "lineIds" });
      return;
    }
    if (!note.trim()) {
      setError({ error: "Vyplňte doklad (např. číslo technického průkazu nebo faktury).", field: "note" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await onVerify(selectedIds, note.trim());
      if (result) {
        setError(result);
        return;
      }
      setSelected(new Set());
      setNote("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!readOnly ? (
        <div className="flex flex-col gap-3 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-4">
          <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
            Skupina se inventarizuje podle dokladů. Zaškrtněte položky, které doklad ověřuje, a zapište doklad.
            Co ověřit nejde, vysvětlete v Rozdílech.
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="inv-doc-note">Doklad</Label>
            <Input
              id="inv-doc-note"
              value={note}
              maxLength={NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={error?.field === "note" ? true : undefined}
              className="max-sm:h-11"
              placeholder="např. technický průkaz, faktura 2026/123"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              className={DIALOG_TOUCH}
              disabled={unverified.length === 0}
              onClick={() =>
                setSelected(selectedIds.length === unverified.length ? new Set() : new Set(unverified.map((l) => l.id)))
              }
            >
              {selectedIds.length === unverified.length && unverified.length > 0 ? "Zrušit výběr" : "Vybrat vše neověřené"}
            </Button>
            <Button
              variant="primary"
              className={DIALOG_TOUCH}
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={() => void submit()}
            >
              <FileCheck2 className="h-4 w-4" aria-hidden />
              {busy ? "Ukládám…" : `Ověřit dokladem (${selectedIds.length})`}
            </Button>
          </div>
          {error ? <InlineError text={error.error} /> : null}
        </div>
      ) : null}

      <ul className="m-0 list-none divide-y divide-[color:var(--mj-line)] rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-0">
        {sorted.map((line) => {
          const selectable = !readOnly && line.status === "missing";
          return (
            <FieldLineRow
              key={line.id}
              line={line}
              detail={
                line.foundMethod === "document" && line.note ? (
                  <p className="m-0 text-[13px] leading-[18px] break-words text-[var(--mj-ink)]">
                    <span className="text-[var(--mj-ink-muted)]">Doklad:</span> {line.note}
                  </p>
                ) : null
              }
              actions={
                selectable ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] leading-5 text-[var(--mj-ink)] sm:min-h-9">
                    <input
                      type="checkbox"
                      className={cn(CHOICE, "h-5 w-5")}
                      checked={selected.has(line.id)}
                      onChange={() => toggle(line.id)}
                    />
                    Ověřit tímto dokladem
                  </label>
                ) : null
              }
            />
          );
        })}
      </ul>
    </div>
  );
}
