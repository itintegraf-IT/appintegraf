"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { BODY_TEXT, MUTED_TEXT, SECTION_HEADING, SettingsPageHeader } from "../_components/SettingsShell";
import { SettingsNotice, type SettingsMessage as FieldMessage } from "../_components/SettingsNotice";
import { InfoGroup } from "../ceny/PriceImportPreview";
import { readApiResponse } from "@/lib/equipment/api-response";
import { cn } from "@/lib/utils";
import { BASELINE_ACTIONS, type BaselineAction, type BaselinePlanRow } from "@/lib/equipment/baseline-import/types";
import {
  appendPreviewFailure,
  BASELINE_ACTION_LABELS,
  defaultSelectedActions,
  notAppliedFileName,
  notAppliedRows,
  notAppliedSheetData,
  partiallyApplicableRows,
  selectedRowNumbers,
  type BaselineApplyResponse,
  type BaselineNotice,
  type BaselinePreviewResponse,
} from "@/lib/equipment/baseline-import/ui";
import { ActionSummaryTable, PlanRowsTable, TotalsTable } from "./BaselineImportPreview";

/*
 * Vzhled (Task 15, artboard Nastaveni): karty Soubor / Výsledek / Náhled, tlačítka a hlášky přímo ze sady.
 * Převzetí stavu se použije pro ostré převzetí v produkci: náhled, kontrolní součty, výběr akcí, Provést i texty
 * jsou beze změny (prevzeti-ui.test.tsx). S náhledem je jedinou červenou akcí Provést vybrané.
 */

const API = "/api/equipment/baseline-import";

/** Odpověď nedorazila celá — dávky se mohly zapsat, nový náhled to ukáže. */
const UNKNOWN_OUTCOME =
  "Odpověď serveru nedorazila — nevíme, které řádky se provedly. Náhled se načítá znovu: provedené řádky v něm uvidíte jako Beze změny.";

const INVENTORY_NOTICE =
  "Probíhá inventura nebo inventarizace — převzetí stavu půjde provést až po jejím dokončení. Náhled slouží jen ke kontrole.";

/** Výsledek provedení spolu s řádky náhledu, ze kterého se provádělo (pro stažení neprovedených). */
type ApplyOutcome = { data: BaselineApplyResponse; rows: BaselinePlanRow[]; fileName: string };

function applyMessage(r: BaselineApplyResponse): FieldMessage {
  const parts = [`Provedeno řádků: ${r.applied}.`];
  if (r.skipped.length) parts.push(`Přeskočeno: ${r.skipped.length}.`);
  if (r.partial.length) parts.push(`Částečně provedeno: ${r.partial.length}.`);
  if (r.failedBatch != null) {
    parts.push(
      `Zápis se zastavil na chybě v dávce ${r.failedBatch} — řádky od ní dál se neprovedly, předchozí dávky zůstaly zapsané. Po kontrole můžete výběr provést znovu, hotové řádky se nezdvojí.`
    );
    return { tone: "error", text: parts.join(" ") };
  }
  return { tone: r.skipped.length || r.partial.length ? "warning" : "success", text: parts.join(" ") };
}

export default function BaselineImportClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BaselinePreviewResponse | null>(null);
  const [selectedActions, setSelectedActions] = useState<Set<BaselineAction>>(new Set());
  const [loading, setLoading] = useState<"preview" | "apply" | null>(null);
  const [message, setMessage] = useState<BaselineNotice | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [outcome, setOutcome] = useState<ApplyOutcome | null>(null);
  const [downloading, setDownloading] = useState(false);

  const rows = preview?.rows ?? [];
  const conflicts = rows.filter((r) => r.state === "conflict");
  const partial = partiallyApplicableRows(rows);
  const decide = rows.filter((r) => r.state === "decide");
  const rowErrors = (preview?.errors ?? []).filter((e) => e.rowNumber > 0);
  const blocked = preview?.inventoryInProgress === true;
  const toApply = preview ? selectedRowNumbers(rows, selectedActions) : [];
  const chosenActions = preview
    ? BASELINE_ACTIONS.filter((a) => selectedActions.has(a) && (preview.counts[a]?.apply ?? 0) > 0)
    : [];
  const busy = loading != null;

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".xlsx")) {
      setMessage({ tone: "error", text: "Povolený formát: .xlsx" });
      return;
    }
    setFile(f);
    setPreview(null);
    setOutcome(null);
    setMessage(null);
  };

  /**
   * `afterApply`: náhled po provedení — ponechá hlášku i výsledek provedení; když se náhled
   * nenačte, jeho chyba se k hlášce o provedení jen přidá (nepřepíše ji).
   */
  const loadPreview = (f: File, afterApply = false) => {
    setLoading("preview");
    if (!afterApply) {
      setMessage(null);
      setOutcome(null);
    }
    const previewFailed = (text: string) =>
      setMessage((prev) => (afterApply ? appendPreviewFailure(prev, text) : { tone: "error", text }));
    const body = new FormData();
    body.append("mode", "preview");
    body.append("file", f);
    fetch(API, { method: "POST", body })
      .then((res) => readApiResponse<BaselinePreviewResponse>(res, "Náhled se nepodařilo načíst."))
      .then((r) => {
        if (!r.ok) {
          setPreview(null);
          previewFailed(r.error);
          return;
        }
        setPreview(r.data);
        setSelectedActions(defaultSelectedActions(r.data.counts));
      })
      .catch(() => {
        // Starý náhled po provedení už neplatí — nenechat ho nabízet k dalšímu provedení.
        if (afterApply) setPreview(null);
        previewFailed("Spojení se serverem selhalo. Zkuste to znovu.");
      })
      .finally(() => setLoading(null));
  };

  const apply = () => {
    if (!file || !preview || !toApply.length) return;
    const fromRows = preview.rows;
    const fromFileName = preview.fileName;
    setLoading("apply");
    setMessage(null);
    setOutcome(null);
    const body = new FormData();
    body.append("mode", "apply");
    body.append("file", file);
    // Server plán přepočítá ze souboru — výběr je jen seznam čísel řádků.
    body.append("rows", JSON.stringify(toApply));
    fetch(API, { method: "POST", body })
      .then((res) => readApiResponse<BaselineApplyResponse>(res, UNKNOWN_OUTCOME))
      .then((r) => {
        setConfirmOpen(false);
        setLoading(null);
        if (!r.ok) {
          setMessage({ tone: "error", text: r.error });
          if (!r.sessionExpired) loadPreview(file, true);
          return;
        }
        setOutcome({ data: r.data, rows: fromRows, fileName: fromFileName });
        setMessage(applyMessage(r.data));
        loadPreview(file, true);
      })
      .catch(() => {
        setConfirmOpen(false);
        setLoading(null);
        setMessage({ tone: "error", text: UNKNOWN_OUTCOME });
        loadPreview(file, true);
      });
  };

  const toggleAction = (a: BaselineAction) =>
    setSelectedActions((prev) => {
      const next = new Set(prev);
      if (next.has(a)) next.delete(a);
      else next.add(a);
      return next;
    });

  const downloadNotApplied = async () => {
    if (!outcome) return;
    setDownloading(true);
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.aoa_to_sheet(notAppliedSheetData(notAppliedRows(outcome.data, outcome.rows)));
      ws["!cols"] = [{ wch: 8 }, { wch: 16 }, { wch: 14 }, { wch: 40 }, { wch: 80 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Neprovedené");
      XLSX.writeFile(wb, notAppliedFileName(outcome.fileName));
    } catch {
      setMessage({ tone: "error", text: "Soubor s neprovedenými řádky se nepodařilo vytvořit." });
    } finally {
      setDownloading(false);
    }
  };

  const notAppliedCount = outcome ? outcome.data.skipped.length + outcome.data.partial.length : 0;

  return (
    <>
      <SettingsPageHeader
        crumb="Převzetí stavu"
        title="Převzetí stavu"
        subtitle="Nahrajte balíček převzetí stavu majetku z účetní evidence a inventury (Excel, list Převzetí). Náhled ukáže, co se u každé akce provede, co je beze změny, co je v konfliktu a co čeká na rozhodnutí. Existující údaje v aplikaci se nepřepisují — doplňuje se jen prázdné. Provedou se jen akce, které zaškrtnete. Opakované nahrání téhož balíčku nic nezdvojí."
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />

      <Card aria-label="Soubor">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <FileSpreadsheet className="h-8 w-8 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="m-0 text-[15px] leading-[22px] font-bold [overflow-wrap:anywhere]">{file ? file.name : "Soubor není vybraný"}</p>
              <p className={MUTED_TEXT}>Excel .xlsx, nejvýš 10 MB</p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              data-testid="baseline-import-file"
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button disabled={busy} onClick={() => fileInputRef.current?.click()}>
              Vybrat soubor
            </Button>
            {/* Červená je Náhled jen do načtení náhledu; s náhledem je jedinou červenou akcí Provést vybrané. */}
            <Button variant={preview ? "secondary" : "primary"} disabled={!file || busy} onClick={() => file && loadPreview(file)}>
              {loading === "preview" ? "Načítám náhled…" : preview ? "Načíst náhled znovu" : "Náhled"}
            </Button>
          </div>
          {message ? (
            <SettingsNotice message={message}>{message.detail ? <p className="m-0">{message.detail}</p> : null}</SettingsNotice>
          ) : null}
        </div>
      </Card>

      {outcome ? (
        <Card aria-label="Výsledek" title="Výsledek provedení">
          <div className="flex flex-col gap-4">
            <p className={cn(BODY_TEXT, "tabular-nums")}>
              Provedeno <strong className="tabular-nums">{outcome.data.applied}</strong> · přeskočeno{" "}
              <strong className="tabular-nums">{outcome.data.skipped.length}</strong> · částečně provedeno{" "}
              <strong className="tabular-nums">{outcome.data.partial.length}</strong>
            </p>
            {outcome.data.failedBatch != null ? (
              <SettingsNotice
                message={{
                  tone: "error",
                  text: `Zápis se zastavil na chybě v dávce ${outcome.data.failedBatch}. Řádky od této dávky dál jsou mezi přeskočenými.`,
                }}
              />
            ) : null}
            <div className="flex flex-col gap-2">
              <InfoGroup title="Přeskočeno" count={outcome.data.skipped.length} note="řádek se neprovedl">
                <NoteList notes={outcome.data.skipped} rows={outcome.rows} />
              </InfoGroup>
              <InfoGroup
                title="Částečně provedeno"
                count={outcome.data.partial.length}
                note="provedlo se jen to, co nebylo v rozporu"
              >
                <NoteList notes={outcome.data.partial} rows={outcome.rows} />
              </InfoGroup>
            </div>
            <div>
              <Button disabled={notAppliedCount === 0 || downloading} onClick={() => void downloadNotApplied()}>
                <Download className="h-4 w-4" aria-hidden />
                Stáhnout neprovedené řádky (Excel)
              </Button>
            </div>
            {outcome.data.totals ? (
              <TotalsTable totals={outcome.data.totals} caption="Kontrolní součty po provedení" afterApply />
            ) : (
              <p className={MUTED_TEXT}>
                Kontrolní součty se po zápisu nepodařilo přepočítat. Aktuální stav ukáže nový náhled.
              </p>
            )}
          </div>
        </Card>
      ) : null}

      {preview ? (
        <Card aria-label="Náhled">
          <div className="flex flex-col gap-4">
            <p className={MUTED_TEXT}>Soubor: {preview.fileName}</p>
            {blocked ? <SettingsNotice message={{ tone: "warning", text: INVENTORY_NOTICE }} /> : null}

            <h2 className={SECTION_HEADING}>Souhrn po akcích</h2>
            <p className={MUTED_TEXT}>
              Zaškrtnuté akce se provedou — jen jejich řádky ve stavu Provede se (řádky v tabulce Provede se částečně
              jen v rozsahu prázdných polí). Konflikty a řádky k rozhodnutí se neprovádějí nikdy.
            </p>
            <ActionSummaryTable
              counts={preview.counts}
              selected={selectedActions}
              disabled={busy || blocked}
              onToggle={toggleAction}
            />

            <h2 className={SECTION_HEADING}>Kontrolní součty</h2>
            <TotalsTable totals={preview.totals} />

            {conflicts.length ? (
              <>
                <h2 className={SECTION_HEADING}>Konflikty ({conflicts.length})</h2>
                <p className={MUTED_TEXT}>
                  Údaj v aplikaci se liší od balíčku nebo řádek nejde provést. Nic se u nich nezmění — vyřešte je ručně a
                  nahrajte balíček znovu.
                </p>
                <PlanRowsTable rows={conflicts} caption="Konflikty" />
              </>
            ) : null}

            {partial.length ? (
              <>
                <h2 className={SECTION_HEADING}>Provede se částečně ({partial.length})</h2>
                <p className={MUTED_TEXT}>
                  Doplní se jen prázdná pole. Údaje, které jsou v aplikaci jinak, zůstanou beze změny — po provedení je
                  najdete mezi Částečně provedenými a vyřešte je jako konflikt.
                </p>
                <PlanRowsTable rows={partial} caption="Provede se částečně" />
              </>
            ) : null}

            {decide.length ? (
              <>
                <h2 className={SECTION_HEADING}>K rozhodnutí ({decide.length})</h2>
                <p className={MUTED_TEXT}>Tyto řádky čekají na rozhodnutí správce a neprovedou se.</p>
                <PlanRowsTable rows={decide} caption="K rozhodnutí" />
              </>
            ) : null}

            <InfoGroup title="Chyby řádků" count={rowErrors.length} note="řádek se neprovede">
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {rowErrors.map((e) => (
                  <li key={`${e.rowNumber}-${e.error}`}>
                    Řádek {e.rowNumber}: {e.error}
                  </li>
                ))}
              </ul>
            </InfoGroup>

            <div>
              <Button variant="primary" disabled={toApply.length === 0 || busy || blocked} onClick={() => setConfirmOpen(true)}>
                Provést vybrané ({toApply.length})
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      <EquipmentDialog
        open={confirmOpen}
        title={`Provést vybrané řádky převzetí stavu (${toApply.length})?`}
        confirmLabel={loading === "apply" ? "Provádím…" : "Provést"}
        destructive
        busy={loading === "apply"}
        onConfirm={apply}
        onCancel={() => setConfirmOpen(false)}
      >
        <p className="m-0">Provedou se řádky ve stavu Provede se u těchto akcí:</p>
        <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
          {chosenActions.map((a) => (
            <li key={a} className="flex justify-between gap-4">
              <span>{BASELINE_ACTION_LABELS[a]}</span>
              <span className="tabular-nums">{preview?.counts[a]?.apply ?? 0}</span>
            </li>
          ))}
        </ul>
        {chosenActions.includes("vyradit") ? (
          <p className="m-0 mt-2 font-bold">Vyřazení nelze vrátit.</p>
        ) : null}
        <p className="m-0 mt-2">
          Zápis probíhá po dávkách podle souboru {preview?.fileName}; u velkého balíčku může trvat i minuty. Položka, která
          se od náhledu změnila, se přeskočí. Když některá dávka selže, předchozí zůstanou zapsané — opakované provedení
          nic nezdvojí.
        </p>
      </EquipmentDialog>
    </>
  );
}

function NoteList({ notes, rows }: { notes: { rowNumber: number; reason: string }[]; rows: BaselinePlanRow[] }) {
  const byRow = new Map(rows.map((r) => [r.rowNumber, r]));
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {notes.map((n) => {
        const row = byRow.get(n.rowNumber);
        return (
          <li key={n.rowNumber}>
            Řádek {n.rowNumber}
            {row ? ` · ${BASELINE_ACTION_LABELS[row.action]}` : ""}
            {row?.assetTag ? <span className="font-mono"> ({row.assetTag})</span> : null}: {n.reason}
          </li>
        );
      })}
    </ul>
  );
}
