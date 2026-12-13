"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { EquipmentDialog } from "./EquipmentDialog";
import { Input, Label } from "./ui/Field";
import { readApiResponse, readPdfResponse } from "@/lib/equipment/api-response";
import { labelsPerPage, nextStartPosition, type EquipmentLabelGridSpec } from "@/lib/equipment/label-layout";
import { labelsCountLabel } from "@/lib/equipment/label-text";

/** Kde na archu tisk naposledy skončil — další tisk v téže relaci na něj naváže. */
const NEXT_START_KEY = "equipment-label-next-start";

function readStoredStart(): number | null {
  try {
    const value = Number(sessionStorage.getItem(NEXT_START_KEY));
    return Number.isInteger(value) && value >= 1 ? value : null;
  } catch {
    return null;
  }
}

function storeStart(value: number) {
  try {
    sessionStorage.setItem(NEXT_START_KEY, String(value));
  } catch {
    // Bez úložiště začne příští tisk na pozici 1.
  }
}

/**
 * Náhled archu na obrazovce: pozice před začátkem jsou použité (plné, tlumené), tištěné pozice mají
 * modrou výplň a linku, prázdné čárkovanou linku. Vybraný začátek nese navíc 2px prstenec v barvě textu
 * (fokus z klávesnice kreslí téma zvlášť obrysem). Jen proměnné `--mj-*`; tištěné PDF se tím nemění.
 */
export function SheetPicker({
  spec,
  start,
  count,
  onPick,
}: {
  spec: EquipmentLabelGridSpec;
  start: number;
  count: number;
  onPick: (position: number) => void;
}) {
  const perPage = labelsPerPage(spec);
  const lastOnSheet = Math.min(perPage, start + count - 1);
  return (
    <div
      className="grid w-full max-w-60 gap-1 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] p-1.5"
      style={{ gridTemplateColumns: `repeat(${spec.cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: perPage }, (_, i) => {
        const position = i + 1;
        const used = position < start;
        const printing = position >= start && position <= lastOnSheet;
        return (
          <button
            key={position}
            type="button"
            onClick={() => onPick(position)}
            aria-label={`Začít na pozici ${position}`}
            aria-pressed={position === start}
            className={cn(
              "cursor-pointer rounded-[var(--mj-radius-sm)] border text-[10px] leading-none tabular-nums",
              used
                ? "border-transparent bg-[var(--mj-line)] text-[var(--mj-ink-muted)]"
                : printing
                  ? "border-[color:var(--mj-info)] bg-[var(--mj-info-soft)] font-bold text-[var(--mj-ink)]"
                  : "border-dashed border-[color:var(--mj-line-strong)] bg-[var(--mj-surface-raised)] text-[var(--mj-ink-muted)]",
              position === start && "ring-2 ring-[color:var(--mj-ink)]",
            )}
            style={{ aspectRatio: `${spec.labelWidthMm} / ${spec.labelHeightMm}` }}
          >
            {position}
          </button>
        );
      })}
    </div>
  );
}

type Props = {
  open: boolean;
  kind: "item" | "room";
  ids: number[];
  /** Smí potvrdit vytištění (zápis do skupiny položek / správa evidence u místností). */
  canConfirm: boolean;
  onClose: () => void;
  /** Po potvrzení: potvrzená ID (server z nich zapsal jen tisknutelné) a počet zapsaných. */
  onConfirmed?: (ids: number[], updated: number) => void;
};

/**
 * Tisk štítků: výběr pozice na načatém archu → stažení PDF → potvrzení, že se štítky
 * opravdu vytiskly. Teprve potvrzení zapíše štítky jako vytištěné.
 */
export function LabelPrintDialog({ open, kind, ids, canConfirm, onClose, onConfirmed }: Props) {
  const [spec, setSpec] = useState<EquipmentLabelGridSpec | null>(null);
  const [start, setStart] = useState(1);
  const [step, setStep] = useState<"setup" | "confirm">("setup");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [printedCount, setPrintedCount] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [missing, setMissing] = useState(0);
  /** Pořadí požadavku na PDF; zavření dialogu ho zneplatní a pozdní odpověď se zahodí. */
  const requestRef = useRef(0);

  // Odchod ze stránky během generování PDF: pozdní odpověď už nic nestáhne.
  useEffect(() => {
    const requests = requestRef;
    return () => {
      requests.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    fetch("/api/equipment/settings/label-grid")
      .then((res) =>
        readApiResponse<{ activeSpec: EquipmentLabelGridSpec }>(res, "Nastavení štítků se nepodařilo načíst.")
      )
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setSpec(result.data.activeSpec);
        const stored = readStoredStart();
        setStart(stored && stored <= labelsPerPage(result.data.activeSpec) ? stored : 1);
      })
      .catch(() => setError("Spojení se serverem selhalo. Zkuste to znovu."));
  }, [open]);

  const perPage = spec ? labelsPerPage(spec) : 1;

  const close = () => {
    requestRef.current += 1;
    setStep("setup");
    setError("");
    setPrintedCount(0);
    setSkipped(0);
    setMissing(0);
    onClose();
  };

  const download = () => {
    if (!spec || busy) return;
    setBusy(true);
    setError("");
    const request = ++requestRef.current;
    fetch(kind === "item" ? "/api/equipment/labels" : "/api/equipment/rooms/labels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, startPosition: start }),
    })
      .then((res) => readPdfResponse(res, "PDF štítků se nepodařilo připravit."))
      .then((result) => {
        if (request !== requestRef.current) return; // dialog se mezitím zavřel — nic nestahovat
        if (!result.ok) {
          setError(result.error);
          return;
        }
        const printed = Number(result.headers.get("x-labels-count")) || 0;
        setPrintedCount(printed);
        setSkipped(Number(result.headers.get("x-labels-skipped")) || 0);
        setMissing(Number(result.headers.get("x-labels-missing")) || 0);
        const href = URL.createObjectURL(result.blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = kind === "item" ? "majetek-stitky.pdf" : "stitky-mistnosti.pdf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 60_000);
        if (!canConfirm) storeStart(nextStartPosition(start, printed, perPage));
        setStep("confirm");
      })
      .catch(() => {
        if (request === requestRef.current) setError("Spojení se serverem selhalo. Nic se nestáhlo — zkuste to znovu.");
      })
      .finally(() => setBusy(false));
  };

  const confirmPrinted = () => {
    if (busy) return;
    setBusy(true);
    setError("");
    fetch("/api/equipment/labels/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, ids, printed: true }),
    })
      .then((res) => readApiResponse<{ updated: number }>(res, "Potvrzení se nepodařilo uložit."))
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        storeStart(nextStartPosition(start, printedCount, perPage));
        onConfirmed?.(ids, result.data.updated);
        close();
      })
      .catch(() =>
        setError(
          "Spojení se serverem selhalo — nevíme, jestli se potvrzení uložilo. Obnovte stránku a zkontrolujte stav štítků."
        )
      )
      .finally(() => setBusy(false));
  };

  const errorBox = error ? (
    <p role="alert" className="m-0 flex items-start gap-2 font-bold text-[var(--mj-danger)]">
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {error}
    </p>
  ) : null;

  if (step === "confirm") {
    return (
      <EquipmentDialog
        open={open}
        title="Vytiskly se štítky správně?"
        confirmLabel={canConfirm ? "Ano, označit jako vytištěné" : undefined}
        cancelLabel={canConfirm ? "Ne, zatím ne" : "Hotovo"}
        busy={busy}
        onConfirm={confirmPrinted}
        onCancel={close}
      >
        <div className="flex flex-col gap-3">
          <p className="m-0">
            PDF ({labelsCountLabel(printedCount)}) je stažené. Vytiskněte ho a zkontrolujte, že QR kód i text jsou
            celé.
          </p>
          {skipped > 0 ? (
            <p className="m-0 font-bold text-[var(--mj-ink)]">
              {labelsCountLabel(skipped)} se nevytiskne — položka nemá QR kód.
            </p>
          ) : null}
          {missing > 0 ? (
            <p className="m-0 font-bold text-[var(--mj-ink)]">
              {labelsCountLabel(missing)} se nevytiskne — {kind === "item" ? "položka" : "místnost"} už v evidenci
              není (mezitím ji někdo smazal).
            </p>
          ) : null}
          <p className="m-0">
            {canConfirm
              ? "Teprve potvrzení zapíše štítky jako vytištěné; zmizí z filtru Bez štítku."
              : "Vytištění potvrdí správa evidence."}
          </p>
          {errorBox}
        </div>
      </EquipmentDialog>
    );
  }

  return (
    <EquipmentDialog
      open={open}
      title={`Tisk štítků — ${labelsCountLabel(ids.length)}`}
      confirmLabel={busy ? "Připravuji PDF…" : "Stáhnout PDF"}
      busy={busy || !spec}
      onConfirm={download}
      onCancel={close}
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">
          {spec
            ? `Arch ${spec.labelWidthMm} × ${spec.labelHeightMm} mm, ${perPage} štítků na stránku.`
            : "Načítám nastavení štítků…"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="label-start" className="text-[14px] leading-5">
            Začít na pozici
          </Label>
          <Input
            id="label-start"
            type="number"
            min={1}
            max={perPage}
            value={start}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (Number.isInteger(value) && value >= 1 && value <= perPage) setStart(value);
            }}
            className="w-24 tabular-nums"
            aria-describedby="label-start-of"
          />
          {/* „z N“ patří k poli i pro čtečku (dřív bylo uvnitř <label>). */}
          <span id="label-start-of" className="text-[var(--mj-ink-muted)]">
            z {perPage}
          </span>
        </div>
        {spec ? <SheetPicker spec={spec} start={start} count={ids.length} onPick={setStart} /> : null}
        <p className="m-0 flex items-start gap-2">
          <Printer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Tiskněte ve skutečné velikosti (100 %) — v dialogu tisku vypněte „Přizpůsobit stránce“.
        </p>
        {errorBox}
      </div>
    </EquipmentDialog>
  );
}
