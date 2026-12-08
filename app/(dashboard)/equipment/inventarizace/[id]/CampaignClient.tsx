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
import { StatusMessage, ToneIcon, primaryButton, secondaryButton, type FieldMessage } from "../../inventura/[id]/FieldUi";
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

/** Výpis skupin, které brání spuštění (bez zodpovědné osoby). */
function StartConflictPanel({ conflict, canAdminister }: { conflict: StartConflict; canAdminister: boolean }) {
  return (
    <StatusMessage message={{ tone: "error", text: conflict.error }}>
      {conflict.blockers.length > 0 ? (
        <>
          <p className="font-normal text-foreground">Skupiny bez zodpovědné osoby:</p>
          <ul className="list-disc space-y-0.5 pl-5 font-normal text-foreground">
            {conflict.blockers.map((b) => (
              <li key={b.categoryId}>{b.name}</li>
            ))}
          </ul>
          <p className="font-normal text-foreground">
            {canAdminister ? (
              <>
                Zodpovědnou osobu nastavíte v{" "}
                <Link href="/equipment/settings/categories" className="text-primary underline">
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold break-words">{campaign.name}</h1>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <ToneIcon tone={status.tone} />
              {status.label}
            </span>
            <span>k datu {formatAsOfDate(campaign.asOfDate)}</span>
          </p>
        </div>
        <Link href="/equipment/inventarizace" className={secondaryButton}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Přehled inventarizací
        </Link>
      </div>

      <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-border bg-card p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Odpovědná za provedení inventarizace</dt>
          <dd className="font-medium">{campaign.managerName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Zahájení / ukončení</dt>
          <dd className="font-medium">
            {started ? `${started} – ${closed ?? "probíhá"}` : "Nezahájeno"}
          </dd>
        </div>
        {campaign.status !== "draft" ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Inventury skupin</dt>
            <dd className="font-medium">
              {progress.total} celkem · probíhá {progress.inProgress} · odevzdáno {progress.submitted} · schváleno{" "}
              {progress.approved}
            </dd>
          </div>
        ) : null}
        {campaign.notes ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Poznámka</dt>
            <dd className="whitespace-pre-line">{campaign.notes}</dd>
          </div>
        ) : null}
      </dl>

      {message ? <StatusMessage message={message} /> : null}
      {startConflict && campaign.status === "draft" ? (
        <StartConflictPanel conflict={startConflict} canAdminister={canAdminister} />
      ) : null}

      {actions.canStart ? (
        <section className="space-y-2 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Inventarizace je připravená. Před spuštěním mějte hotovou přípravu dat (místnosti, štítky) a zodpovědné
            osoby u všech skupin s majetkem.
          </p>
          {otherActive ? (
            <StatusMessage message={{ tone: "info", text: "Spustit ji lze až po uzavření probíhající inventarizace." }}>
              <Link href={`/equipment/inventarizace/${otherActive.id}`} className="text-primary underline">
                Otevřít „{otherActive.name}“
              </Link>
            </StatusMessage>
          ) : null}
          <button
            type="button"
            className={primaryButton}
            disabled={otherActive !== null}
            onClick={() => openDialog(() => setStartOpen(true))}
          >
            <Play className="h-4 w-4" aria-hidden />
            Spustit inventarizaci…
          </button>
        </section>
      ) : null}

      {campaign.status === "active" ? (
        <section className="space-y-2 rounded-xl border border-border bg-card p-4">
          {actions.closeBlocker ? <p className="text-sm text-muted-foreground">{actions.closeBlocker}</p> : null}
          <button
            type="button"
            className={secondaryButton}
            disabled={!actions.canClose}
            onClick={() => openDialog(() => setCloseOpen(true))}
          >
            <Lock className="h-4 w-4" aria-hidden />
            Uzavřít inventarizaci…
          </button>
        </section>
      ) : null}

      {groups.length > 0 ? (
        <section aria-labelledby="campaign-reports-heading" className="space-y-1">
          <h2 id="campaign-reports-heading" className="text-lg font-semibold">
            Souhrnný soupis
          </h2>
          <ReportLinks links={reportLinks("campaign", campaign.id, campaignReportsApproved(statuses))} />
        </section>
      ) : null}

      <section aria-labelledby="campaign-groups-heading" className="space-y-2">
        <h2 id="campaign-groups-heading" className="text-lg font-semibold">
          Inventury skupin
        </h2>
        {groups.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Inventury skupin vzniknou spuštěním inventarizace.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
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
