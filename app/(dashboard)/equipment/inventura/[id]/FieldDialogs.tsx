"use client";

import { useMemo, useState } from "react";
import { AlertCircle, Search } from "lucide-react";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import {
  needsCount,
  needsExplanation,
  searchMissingLines,
  type FieldCounters,
  type FieldViewLine,
} from "@/lib/equipment/inventory-field-view";
import { FieldLineRow, LinePhoto, LineStatus, secondaryButton } from "./FieldUi";

const errorText = "flex items-start gap-2 text-sm font-medium text-primary dark:text-destructive";

function InlineError({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p role="alert" className={`mt-3 ${errorText}`}>
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** Zjištěný počet u počítané položky (po skenu nebo z řádku). Rodič mění `key` podle řádku. */
export function CountDialog({
  line,
  busy,
  error,
  onSave,
  onCancel,
}: {
  line: FieldViewLine | null;
  busy: boolean;
  error: string;
  onSave: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(line?.countedQty != null ? String(line.countedQty) : "");
  return (
    <EquipmentDialog
      open={line != null}
      title="Zjištěný počet"
      confirmLabel="Uložit počet"
      cancelLabel="Později"
      busy={busy}
      onConfirm={() => onSave(value)}
      onCancel={onCancel}
    >
      {line ? (
        <div className="space-y-3 text-foreground">
          <div className="flex items-center gap-3">
            <LinePhoto url={line.photoUrl} />
            <div className="min-w-0">
              <p className="font-medium break-words">{line.name}</p>
              {line.assetTag ? <p className="font-mono text-xs text-muted-foreground">{line.assetTag}</p> : null}
            </div>
          </div>
          <p className="text-muted-foreground">
            V evidenci: <strong className="text-foreground">{line.expectedQty ?? "?"} ks</strong>. Kolik kusů je
            tu skutečně? Počet 0 znamená, že položka chybí.
          </p>
          <label htmlFor="inv-count" className="block text-sm font-medium">
            Zjištěný počet (ks)
          </label>
          <input
            id="inv-count"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy) {
                e.preventDefault();
                onSave(value);
              }
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "inv-count-error" : undefined}
            className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-lg"
          />
          {error ? (
            <p id="inv-count-error" role="alert" className={errorText}>
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </EquipmentDialog>
  );
}

/** „Najít ručně“: položka bez štítku (nebo s nečitelným) — hledání v chybějících a ruční nález. */
export function ManualFindDialog({
  open,
  lines,
  openRoomName,
  busyLineId,
  error,
  onFound,
  onCancel,
}: {
  open: boolean;
  lines: FieldViewLine[];
  openRoomName: string | null;
  busyLineId: number | null;
  error: string;
  onFound: (line: FieldViewLine) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState("");
  const hits = useMemo(() => searchMissingLines(lines, query), [lines, query]);
  return (
    <EquipmentDialog open={open} title="Najít ručně" cancelLabel="Zavřít" busy={busyLineId != null} onCancel={onCancel}>
      <div className="space-y-3 text-foreground">
        <p className="text-muted-foreground">
          {openRoomName
            ? `Nález se zapíše do otevřené místnosti ${openRoomName}.`
            : "Žádná místnost není otevřená — nález se zapíše bez místnosti. Pro zápis místnosti nejdřív naskenujte QR místnosti."}
        </p>
        <label htmlFor="inv-find" className="block text-sm font-medium">
          Název nebo inventární číslo
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3 h-5 w-5 text-muted-foreground" aria-hidden />
          <input
            id="inv-find"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            className="min-h-11 w-full rounded-lg border border-border bg-background pr-3 pl-10"
          />
        </div>
        <InlineError text={error} />
        {hits.length === 0 ? (
          <p className="text-muted-foreground">Žádná chybějící položka neodpovídá hledání.</p>
        ) : (
          <ul className="divide-y divide-border">
            {hits.map((line) => (
              <FieldLineRow
                key={line.id}
                line={line}
                detail={
                  line.expectedRoomName ? (
                    <p className="text-xs text-muted-foreground">Evidováno: {line.expectedRoomName}</p>
                  ) : null
                }
                actions={
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={busyLineId != null}
                    onClick={() => onFound(line)}
                  >
                    {busyLineId === line.id ? "Ukládám…" : line.isCounted ? "Zadat počet" : "Nalezeno ručně"}
                  </button>
                }
              />
            ))}
          </ul>
        )}
      </div>
    </EquipmentDialog>
  );
}

export type RoomSummary = {
  roomName: string;
  found: number;
  missing: { id: number; name: string; assetTag: string | null; photoUrl: string | null }[];
};

/** „Hotovo v místnosti“: souhrn nalezených a chybějících (s fotkami). */
export function RoomSummaryDialog({ summary, onClose }: { summary: RoomSummary | null; onClose: () => void }) {
  return (
    <EquipmentDialog open={summary != null} title={`Hotovo: ${summary?.roomName ?? ""}`} cancelLabel="Zavřít" onCancel={onClose}>
      {summary ? (
        <div className="space-y-3 text-foreground">
          <p>
            Nalezeno: <strong>{summary.found}</strong> · Chybí: <strong>{summary.missing.length}</strong>
          </p>
          {summary.missing.length === 0 ? (
            <p className="text-muted-foreground">Vše, co tu mělo být, je nalezené.</p>
          ) : (
            <>
              <p className="text-muted-foreground">
                Chybějící položky můžete ještě najít jinde, nebo jim v Rozdílech doplnit vysvětlení. Místnost jde
                znovu otevřít skenem jejího QR kódu.
              </p>
              <ul className="divide-y divide-border">
                {summary.missing.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2">
                    <LinePhoto url={m.photoUrl} />
                    <div className="min-w-0">
                      <p className="font-medium break-words">{m.name}</p>
                      <p className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                        {m.assetTag ? <span className="font-mono text-xs">{m.assetTag}</span> : null}
                        <LineStatus line={{ status: "missing", foundMethod: null }} />
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </EquipmentDialog>
  );
}

/** Vysvětlení rozdílu a volitelný návrh řešení. Rodič mění `key` podle řádku. */
export function ExplainDialog({
  line,
  busy,
  error,
  onSave,
  onCancel,
}: {
  line: FieldViewLine | null;
  busy: boolean;
  error: string;
  onSave: (explanation: string, proposedAction: "dispose" | "move" | null) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(line?.explanation ?? "");
  const [proposed, setProposed] = useState<"none" | "dispose" | "move">(
    line?.proposedAction === "dispose" || line?.proposedAction === "move" ? line.proposedAction : "none"
  );
  const canMove = line?.status === "unexpected" && line.foundRoomId != null;
  const options: { value: "none" | "dispose" | "move"; label: string }[] = [
    { value: "none", label: "Bez návrhu" },
    { value: "dispose", label: "Navrhnout k vyřazení" },
    ...(canMove || proposed === "move"
      ? [{ value: "move" as const, label: "Přesunout do zjištěné místnosti" }]
      : []),
  ];
  return (
    <EquipmentDialog
      open={line != null}
      title="Vysvětlení rozdílu"
      confirmLabel="Uložit vysvětlení"
      busy={busy}
      onConfirm={() => onSave(text, proposed === "none" ? null : proposed)}
      onCancel={onCancel}
    >
      {line ? (
        <div className="space-y-3 text-foreground">
          <p className="font-medium break-words">{line.name}</p>
          <label htmlFor="inv-explain" className="block text-sm font-medium">
            Vysvětlení {line.status === "missing" ? "(povinné u chybějící položky)" : ""}
          </label>
          <textarea
            id="inv-explain"
            rows={3}
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
            placeholder="např. vyřazeno v létě, zapůjčeno na pobočku…"
          />
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Návrh řešení</legend>
            {options.map((o) => (
              <label key={o.value} className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="inv-proposed"
                  value={o.value}
                  checked={proposed === o.value}
                  onChange={() => setProposed(o.value)}
                  className="h-5 w-5"
                />
                {o.label}
              </label>
            ))}
          </fieldset>
          <InlineError text={error} />
        </div>
      ) : null}
    </EquipmentDialog>
  );
}

/** Odevzdání ke schválení — souhrn a případné překážky ze serveru. */
export function SubmitDialog({
  open,
  counters,
  lines,
  busy,
  error,
  blockers,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  counters: FieldCounters;
  lines: FieldViewLine[];
  busy: boolean;
  error: string;
  blockers: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const unexplained = lines.filter(needsExplanation).length;
  const uncounted = lines.filter(needsCount).length;
  const unexpected = lines.filter((l) => l.status === "unexpected").length;
  return (
    <EquipmentDialog
      open={open}
      title="Odevzdat inventuru ke schválení?"
      confirmLabel="Odevzdat"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <div className="space-y-2 text-foreground">
        <ul className="space-y-1">
          <li>
            Nalezeno <strong>{counters.found}</strong> z <strong>{counters.expected}</strong>
          </li>
          <li>
            Chybí: <strong>{counters.remaining}</strong>
            {unexplained > 0 ? ` (bez vysvětlení ${unexplained})` : ""}
          </li>
          {uncounted > 0 ? (
            <li>
              Zbývá spočítat: <strong>{uncounted}</strong>
            </li>
          ) : null}
          {unexpected > 0 ? (
            <li>
              Nalezeno jinde: <strong>{unexpected}</strong>
            </li>
          ) : null}
          {counters.extra > 0 ? (
            <li>
              Navíc: <strong>{counters.extra}</strong>
            </li>
          ) : null}
        </ul>
        <p className="text-muted-foreground">
          Po odevzdání už nepůjde skenovat ani nic měnit. Správce inventuru schválí, nebo ji vrátí k doplnění.
        </p>
        {blockers.length > 0 ? (
          <div role="alert" className={errorText}>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p>Inventuru zatím nelze odevzdat:</p>
              <ul className="list-disc pl-5">
                {blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <InlineError text={error} />
        )}
      </div>
    </EquipmentDialog>
  );
}
