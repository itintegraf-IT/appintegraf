"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Lock, Play } from "lucide-react";
import {
  campaignActions,
  campaignProgress,
  campaignReportsApproved,
  campaignStatusLabel,
  formatAsOfDate,
  formatMoment,
  parseStartConflict,
  reportLinks,
  type StartConflict,
} from "@/lib/equipment/inventory-campaign-view";
import { DIALOG_TOUCH } from "../../_components/EquipmentDialog";
import { Badge } from "../../_components/ui/Badge";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { StatusMessage, type FieldMessage } from "../../inventura/[id]/FieldUi";
import { LONG_ACTION_TIMEOUT_MS, postCampaignApi } from "../campaign-api";
import { ApproveDialog, CloseDialog, RETURN_NOTE_MAX, ReturnDialog, StartDialog } from "./CampaignDialogs";
import { CampaignGroupRow, ReportLinks, type CampaignGroup } from "./CampaignGroupRow";

type Campaign = {
  id: number;
  name: string;
  /** YYYY-MM-DD */
  asOfDate: string;
  status: string;
  managerName: string;
  startedAt: string | null;
  closedAt: string | null;
  notes: string | null;
};

type Props = {
  campaign: Campaign;
  groups: CampaignGroup[];
  /** Jiná probíhající inventarizace (jen u připravené — brání spuštění). */
  otherActive: { id: number; name: string } | null;
  /** Správce modulu — smí nastavit zodpovědné osoby skupin. */
  canAdminister: boolean;
};

/*
 * Vzhled (Task 14, vzor Inventarizace): hlavička se štítkem stavu, údaje v kartě, hlášení `Alert`, karty akcí
 * a seznam skupin. Jediná červená hlavní akce: u připravené Spustit, u probíhající Uzavřít inventarizaci
 * (zakázané, dokud nejsou všechny skupiny schválené — jako dřív). Na telefonu tlačítka 44 px (`DIALOG_TOUCH`).
 */
const HEADING = "m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]";
const BOX = "rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)]";
const MUTED = "m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]";
// Hover jen zesílí podtržení: barva zůstává --mj-primary-text (tmavší --mj-primary-hover má v tmavém režimu kontrast ~2,2 : 1).
const LINK = "font-bold text-[var(--mj-primary-text)] underline underline-offset-2 hover:decoration-2";
const DT = "text-[12px] leading-4 font-bold tracking-[0.04em] text-[var(--mj-ink-muted)] uppercase";
const DD = "m-0 font-bold text-[var(--mj-ink)]";

/** Výpis skupin, které brání spuštění (bez zodpovědné osoby). */
function StartConflictPanel({ conflict, canAdminister }: { conflict: StartConflict; canAdminister: boolean }) {
  return (
    <StatusMessage message={{ tone: "error", text: conflict.error }}>
      {conflict.blockers.length > 0 ? (
        <>
          <p className="m-0">Skupiny bez zodpovědné osoby:</p>
          <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5">
            {conflict.blockers.map((b) => (
              <li key={b.categoryId}>{b.name}</li>
            ))}
          </ul>
          <p className="m-0">
            {canAdminister ? (
              <>
                Zodpovědnou osobu nastavíte v{" "}
                <Link href="/equipment/settings/categories" className={LINK}>
                  Nastavení → Skupiny majetku
                </Link>
                , pak inventarizaci spusťte znovu.
              </>
            ) : (
              "Zodpovědnou osobu nastaví správce modulu v Nastavení → Skupiny majetku; pak inventarizaci spusťte znovu."
            )}
          </p>
        </>
      ) : null}
    </StatusMessage>
  );
}

export function CampaignClient({ campaign, groups, otherActive, canAdminister }: Props) {
  const router = useRouter();
  const [message, setMessage] = useState<FieldMessage | null>(null);
  const [startConflict, setStartConflict] = useState<StartConflict | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [approveTarget, setApproveTarget] = useState<CampaignGroup | null>(null);
  const [returnTarget, setReturnTarget] = useState<CampaignGroup | null>(null);
  const [returnNote, setReturnNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  const statuses = groups.map((g) => g.status);
  const status = campaignStatusLabel(campaign.status);
  const actions = campaignActions(campaign.status, statuses);
  const progress = campaignProgress(statuses);
  const started = formatMoment(campaign.startedAt);
  const closed = formatMoment(campaign.closedAt);
  const campaignUrl = `/api/equipment/inventory-campaigns/${campaign.id}`;

  const openDialog = (open: () => void) => {
    setDialogError("");
    setNoteError("");
    open();
  };

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setDialogError("");
    const result = await postCampaignApi<{ inventories: number }>(
      campaignUrl,
      { action: "start" },
      "Inventarizaci se nepodařilo spustit.",
      LONG_ACTION_TIMEOUT_MS
    );
    setBusy(false);
    if (result.ok) {
      setStartOpen(false);
      setStartConflict(null);
      setMessage({ tone: "success", text: `Inventarizace běží — založeno inventur skupin: ${result.data.inventories}.` });
      router.refresh();
      return;
    }
    if (result.status === 409) {
      // Překážka spuštění (skupiny bez zodpovědné osoby, jiná probíhající…) — výpis na stránce, ne v dialogu.
      setStartOpen(false);
      setStartConflict(parseStartConflict(result.raw, result.error));
      router.refresh();
      return;
    }
    setDialogError(result.error);
  };

  const close = async () => {
    if (busy) return;
    setBusy(true);
    setDialogError("");
    const result = await postCampaignApi(campaignUrl, { action: "close" }, "Inventarizaci se nepodařilo uzavřít.");
    setBusy(false);
    if (result.ok) {
      setCloseOpen(false);
      setMessage({ tone: "success", text: "Inventarizace je uzavřená." });
      router.refresh();
      return;
    }
    setDialogError(result.error);
    if (result.status === 409) router.refresh();
  };

  const approve = async () => {
    const target = approveTarget;
    if (!target || busy) return;
    setBusy(true);
    setDialogError("");
    const result = await postCampaignApi(
      `/api/equipment/inventories/${target.id}/review`,
      { action: "approve" },
      "Inventuru se nepodařilo schválit.",
      LONG_ACTION_TIMEOUT_MS
    );
    setBusy(false);
    if (result.ok) {
      setApproveTarget(null);
      setMessage({ tone: "success", text: `Inventura „${target.categoryName}“ je schválená a uzamčená.` });
      router.refresh();
      return;
    }
    setDialogError(result.error);
    if (result.status === 409) router.refresh();
  };

  const returnBack = async () => {
    const target = returnTarget;
    if (!target || busy) return;
    const note = returnNote.trim();
    if (!note) {
      setNoteError("Napište, co je potřeba doplnit.");
      return;
    }
    setBusy(true);
    setDialogError("");
    setNoteError("");
    const result = await postCampaignApi(
      `/api/equipment/inventories/${target.id}/review`,
      { action: "return", note },
      "Inventuru se nepodařilo vrátit."
    );
    setBusy(false);
    if (result.ok) {
      setReturnTarget(null);
      setReturnNote("");
      setMessage({ tone: "success", text: `Inventura „${target.categoryName}“ je vrácená k doplnění.` });
      router.refresh();
      return;
    }
    if (result.field === "note") setNoteError(result.error);
    else setDialogError(result.error);
    if (result.status === 409) router.refresh();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-[28px] leading-9 font-extrabold break-words text-[var(--mj-ink)]">{campaign.name}</h1>
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span className="tabular-nums">k datu {formatAsOfDate(campaign.asOfDate)}</span>
          </p>
        </div>
        <ButtonLink href="/equipment/inventarizace" className={DIALOG_TOUCH}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Přehled inventarizací
        </ButtonLink>
      </div>

      <dl className={`m-0 grid gap-x-6 gap-y-3 p-5 text-[14px] leading-5 sm:grid-cols-2 ${BOX}`}>
        <div className="flex flex-col gap-1">
          <dt className={DT}>Odpovědná za provedení inventarizace</dt>
          <dd className={DD}>{campaign.managerName}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className={DT}>Zahájení / ukončení</dt>
          <dd className={`${DD} tabular-nums`}>
            {started ? `${started} – ${closed ?? "probíhá"}` : "Nezahájeno"}
          </dd>
        </div>
        {campaign.status !== "draft" ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <dt className={DT}>Inventury skupin</dt>
            <dd className={`${DD} tabular-nums`}>
              {progress.total} celkem · probíhá {progress.inProgress} · odevzdáno {progress.submitted} · schváleno{" "}
              {progress.approved}
            </dd>
          </div>
        ) : null}
        {campaign.notes ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <dt className={DT}>Poznámka</dt>
            <dd className="m-0 whitespace-pre-line text-[var(--mj-ink)]">{campaign.notes}</dd>
          </div>
        ) : null}
      </dl>

      {message ? <StatusMessage message={message} /> : null}
      {startConflict && campaign.status === "draft" ? (
        <StartConflictPanel conflict={startConflict} canAdminister={canAdminister} />
      ) : null}

      {actions.canStart ? (
        <section className={`flex flex-col items-start gap-3 p-5 ${BOX}`}>
          <p className={MUTED}>
            Inventarizace je připravená. Před spuštěním mějte hotovou přípravu dat (místnosti, štítky) a zodpovědné
            osoby u všech skupin s majetkem.
          </p>
          {otherActive ? (
            <StatusMessage message={{ tone: "info", text: "Spustit ji lze až po uzavření probíhající inventarizace." }}>
              <Link href={`/equipment/inventarizace/${otherActive.id}`} className={LINK}>
                Otevřít „{otherActive.name}“
              </Link>
            </StatusMessage>
          ) : null}
          <Button
            variant="primary"
            className={DIALOG_TOUCH}
            disabled={otherActive !== null}
            onClick={() => openDialog(() => setStartOpen(true))}
          >
            <Play className="h-4 w-4" aria-hidden />
            Spustit inventarizaci…
          </Button>
        </section>
      ) : null}

      {campaign.status === "active" ? (
        <section className={`flex flex-col items-start gap-3 p-5 ${BOX}`}>
          {actions.closeBlocker ? <p className={MUTED}>{actions.closeBlocker}</p> : null}
          <Button
            variant="primary"
            className={DIALOG_TOUCH}
            disabled={!actions.canClose}
            onClick={() => openDialog(() => setCloseOpen(true))}
          >
            <Lock className="h-4 w-4" aria-hidden />
            Uzavřít inventarizaci…
          </Button>
        </section>
      ) : null}

      {groups.length > 0 ? (
        <section aria-labelledby="campaign-reports-heading" className="flex flex-col gap-1">
          <h2 id="campaign-reports-heading" className={HEADING}>
            Souhrnný soupis
          </h2>
          <ReportLinks links={reportLinks("campaign", campaign.id, campaignReportsApproved(statuses))} />
        </section>
      ) : null}

      <section aria-labelledby="campaign-groups-heading" className="flex flex-col gap-2">
        <h2 id="campaign-groups-heading" className={HEADING}>
          Inventury skupin
        </h2>
        {groups.length === 0 ? (
          <p className={`m-0 p-4 text-[14px] leading-5 text-[var(--mj-ink-muted)] ${BOX}`}>
            Inventury skupin vzniknou spuštěním inventarizace.
          </p>
        ) : (
          <ul className={`m-0 list-none divide-y divide-[color:var(--mj-line)] overflow-hidden p-0 ${BOX}`}>
            {groups.map((g) => (
              <CampaignGroupRow
                key={g.id}
                group={g}
                campaignStatus={campaign.status}
                onApprove={(group) => openDialog(() => setApproveTarget(group))}
                onReturn={(group) =>
                  openDialog(() => {
                    setReturnNote("");
                    setReturnTarget(group);
                  })
                }
              />
            ))}
          </ul>
        )}
      </section>

      <StartDialog
        open={startOpen}
        name={campaign.name}
        busy={busy}
        error={dialogError}
        onConfirm={() => void start()}
        onCancel={() => setStartOpen(false)}
      />
      <CloseDialog
        open={closeOpen}
        name={campaign.name}
        groups={groups.length}
        busy={busy}
        error={dialogError}
        onConfirm={() => void close()}
        onCancel={() => setCloseOpen(false)}
      />
      <ApproveDialog
        group={approveTarget}
        busy={busy}
        error={dialogError}
        onConfirm={() => void approve()}
        onCancel={() => setApproveTarget(null)}
      />
      <ReturnDialog
        group={returnTarget}
        note={returnNote}
        onNoteChange={(value) => setReturnNote(value.slice(0, RETURN_NOTE_MAX))}
        busy={busy}
        error={dialogError}
        noteError={noteError}
        onConfirm={() => void returnBack()}
        onCancel={() => setReturnTarget(null)}
      />
    </div>
  );
}
