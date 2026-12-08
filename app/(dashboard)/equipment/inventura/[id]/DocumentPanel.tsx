"use client";

import { useState } from "react";
import { AlertCircle, FileCheck2 } from "lucide-react";
import type { FieldViewLine } from "@/lib/equipment/inventory-field-view";
import { FieldLineRow, primaryButton, secondaryButton } from "./FieldUi";

const NOTE_MAX = 255;

/**
 * Inventura dokladem (skupiny bez štítků — auta, budovy, software): místo kamery seznam se zaškrtnutím
 * a pole „Doklad“. Ověřené řádky ukazují doklad.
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
    <div className="space-y-4">
      {!readOnly ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-3">
          <p className="text-sm text-muted-foreground">
            Skupina se inventarizuje podle dokladů. Zaškrtněte položky, které doklad ověřuje, a zapište doklad.
            Co ověřit nejde, vysvětlete v Rozdílech.
          </p>
          <label htmlFor="inv-doc-note" className="block text-sm font-medium">
            Doklad
          </label>
          <input
            id="inv-doc-note"
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={error?.field === "note" ? true : undefined}
            className="min-h-11 w-full rounded-lg border border-border bg-background px-3"
            placeholder="např. technický průkaz, faktura 2026/123"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              disabled={unverified.length === 0}
              onClick={() =>
                setSelected(selectedIds.length === unverified.length ? new Set() : new Set(unverified.map((l) => l.id)))
              }
            >
              {selectedIds.length === unverified.length && unverified.length > 0 ? "Zrušit výběr" : "Vybrat vše neověřené"}
            </button>
            <button type="button" className={primaryButton} disabled={busy} onClick={() => void submit()}>
              <FileCheck2 className="h-5 w-5" aria-hidden />
              {busy ? "Ukládám…" : `Ověřit dokladem (${selectedIds.length})`}
            </button>
          </div>
          {error ? (
            <p role="alert" className="flex items-start gap-2 text-sm font-medium text-primary dark:text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {error.error}
            </p>
          ) : null}
        </div>
      ) : null}

      <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3">
        {sorted.map((line) => {
          const selectable = !readOnly && line.status === "missing";
          return (
            <FieldLineRow
              key={line.id}
              line={line}
              detail={
                line.foundMethod === "document" && line.note ? (
                  <p className="text-sm break-words">
                    <span className="text-muted-foreground">Doklad:</span> {line.note}
                  </p>
                ) : null
              }
              actions={
                selectable ? (
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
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
