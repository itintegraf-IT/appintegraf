"use client";

import { useMemo, useState } from "react";
import { CircleAlert, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import { CHOICE } from "../../_components/FormLayout";
import { TERRAIN_INPUT, TERRAIN_LABEL } from "../../_components/TerrainScreen";
import { Button } from "../../_components/ui/Button";
import { Input, Label, Textarea } from "../../_components/ui/Field";
import {
  needsCount,
  needsExplanation,
  searchMissingLines,
  type FieldCounters,
  type FieldViewLine,
} from "@/lib/equipment/inventory-field-view";
import { FieldLineRow, InlineError, LinePhoto, LineStatus, TERRAIN_ROW_BUTTON } from "./FieldUi";

/*
 * Dialogy inventury skupiny. Terénní (počet, najít ručně, souhrn místnosti) se kreslí pod variantou terénu
 * (`InventoryFieldClient` je obalí `data-module-variant="teren"`): vstupy 48 px s písmem 16 px, tlačítka 44 px,
 * plné štítky. Kancelářské (vysvětlení rozdílu = revize, odevzdání) mají běžné téma a prvky sady.
 */

/** Text v těle dialogu (tělo `EquipmentDialog` je jinak 14 px v `--mj-ink-muted`). */
const TERRAIN_BODY = "flex flex-col gap-3 text-[15px] leading-[21px] text-[var(--mj-ink)]";
const OFFICE_BODY = "flex flex-col gap-3 text-[var(--mj-ink)]";
const MUTED = "m-0 text-[var(--mj-ink-muted)]";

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
        <div className={TERRAIN_BODY}>
          <div className="flex items-center gap-3">
            <LinePhoto url={line.photoUrl} />
            <div className="min-w-0">
              <p className="m-0 font-bold break-words">{line.name}</p>
              {line.assetTag ? (
                <p className="m-0 font-mono text-[14px] leading-[18px] text-[var(--mj-ink-muted)]">{line.assetTag}</p>
              ) : null}
            </div>
          </div>
          <p className={MUTED}>
            V evidenci: <strong className="text-[var(--mj-ink)]">{line.expectedQty ?? "?"} ks</strong>. Kolik kusů je
            tu skutečně? Počet 0 znamená, že položka chybí.
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="inv-count" className={TERRAIN_LABEL}>
              Zjištěný počet (ks)
            </Label>
            <Input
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
              className={cn(TERRAIN_INPUT, "text-[18px] tabular-nums")}
            />
          </div>
          <InlineError id="inv-count-error" text={error} />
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
      <div className={TERRAIN_BODY}>
        <p className={MUTED}>
          {openRoomName
            ? `Nález se zapíše do otevřené místnosti ${openRoomName}.`
            : "Žádná místnost není otevřená — nález se zapíše bez místnosti. Pro zápis místnosti nejdřív naskenujte QR místnosti."}
        </p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-find" className={TERRAIN_LABEL}>
            Název nebo inventární číslo
          </Label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-3.5 left-3 h-5 w-5 text-[var(--mj-ink-muted)]" aria-hidden />
            <Input
              id="inv-find"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              className={cn(TERRAIN_INPUT, "pl-10")}
            />
          </div>
        </div>
        <InlineError text={error} />
        {hits.length === 0 ? (
          <p className={MUTED}>Žádná chybějící položka neodpovídá hledání.</p>
        ) : (
          <ul className="m-0 list-none border-b border-[color:var(--mj-line-strong)] p-0">
            {hits.map((line) => (
              <FieldLineRow
                key={line.id}
                terrain
                line={line}
                detail={
                  line.expectedRoomName ? (
                    <p className="m-0 text-[14px] leading-[19px] text-[var(--mj-ink-muted)]">Evidováno: {line.expectedRoomName}</p>
                  ) : null
                }
                actions={
                  <Button
                    size="lg"
                    className={TERRAIN_ROW_BUTTON}
                    disabled={busyLineId != null}
                    onClick={() => onFound(line)}
                  >
                    {busyLineId === line.id ? "Ukládám…" : line.isCounted ? "Zadat počet" : "Nalezeno ručně"}
                  </Button>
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
        <div className={TERRAIN_BODY}>
          <p className="m-0 tabular-nums">
            Nalezeno: <strong>{summary.found}</strong> · Chybí: <strong>{summary.missing.length}</strong>
          </p>
          {summary.missing.length === 0 ? (
            <p className={MUTED}>Vše, co tu mělo být, je nalezené.</p>
          ) : (
            <>
              <p className={MUTED}>
                Chybějící položky můžete ještě najít jinde, nebo jim v Rozdílech doplnit vysvětlení. Místnost jde
                znovu otevřít skenem jejího QR kódu.
              </p>
              <ul className="m-0 list-none border-b border-[color:var(--mj-line-strong)] p-0">
                {summary.missing.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 border-t border-[color:var(--mj-line-strong)] py-2">
                    <LinePhoto url={m.photoUrl} />
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="m-0 font-bold break-words">{m.name}</p>
                      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                        {m.assetTag ? <span className="font-mono text-[14px] leading-[18px] font-bold">{m.assetTag}</span> : null}
                        <LineStatus terrain line={{ status: "missing", foundMethod: null }} />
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
        <div className={OFFICE_BODY}>
          <p className="m-0 font-bold break-words">{line.name}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="inv-explain">
              Vysvětlení {line.status === "missing" ? "(povinné u chybějící položky)" : ""}
            </Label>
            <Textarea
              id="inv-explain"
              rows={3}
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="např. vyřazeno v létě, zapůjčeno na pobočku…"
              // Písmo 16 px na všech šířkách (jako dosud; na telefonu ho dá i sada). `leading-[22px]` znovu,
              // protože tailwind-merge s `text-[16px]` zahodí výšku řádku sady. Kancelářský dialog, bez linky terénu.
              className="text-[16px] leading-[22px]"
            />
          </div>
          <fieldset className="m-0 flex flex-col border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] leading-[18px] font-bold text-[var(--mj-ink)]">Návrh řešení</legend>
            {options.map((o) => (
              <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-3 sm:min-h-9">
                <input
                  type="radio"
                  name="inv-proposed"
                  value={o.value}
                  checked={proposed === o.value}
                  onChange={() => setProposed(o.value)}
                  className={cn(CHOICE, "h-5 w-5")}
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
      <div className={OFFICE_BODY}>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 tabular-nums">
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
        <p className={MUTED}>
          Po odevzdání už nepůjde skenovat ani nic měnit. Správce inventuru schválí, nebo ji vrátí k doplnění.
        </p>
        {blockers.length > 0 ? (
          <div role="alert" className="flex items-start gap-2 text-[14px] leading-5 font-bold text-[var(--mj-danger)]">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="m-0">Inventuru zatím nelze odevzdat:</p>
              <ul className="m-0 list-disc pl-5">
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
