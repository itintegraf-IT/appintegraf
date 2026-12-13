"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight, FileText, MessageSquareWarning, Undo2 } from "lucide-react";
import {
  formatMoment,
  groupInventoryStatusLabel,
  groupRowActions,
  inventoryMethodLabel,
  reportLinks,
} from "@/lib/equipment/inventory-campaign-view";
import { DIALOG_TOUCH } from "../../_components/EquipmentDialog";
import { Badge } from "../../_components/ui/Badge";
import { Button } from "../../_components/ui/Button";

/*
 * Vzhled (Task 14, vzor Inventarizace): řádek skupiny v kartě s linkami, stav jako štítek sady, akce Vrátit /
 * Schválit jako tlačítka sady `secondary` (Schválit s tmavou linkou jako ve vzoru; červená hlavní akce obrazovky
 * je Spustit / Uzavřít inventarizaci). Na telefonu 44 px (`DIALOG_TOUCH`).
 */

/** Inventura skupiny v detailu inventarizace (připravená na serveru). */
export type CampaignGroup = {
  id: number;
  categoryName: string;
  responsibleName: string | null;
  method: string;
  status: string;
  submittedAt: string | null;
  submittedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  returnedNote: string | null;
  found: number;
  expected: number;
  differences: number;
};

/** Odkazy na soupis a rozdíly (PDF / XLSX); před schválením náhled. */
export function ReportLinks({ links }: { links: { href: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <FileText className="h-4 w-4 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
      {links.map((l) => (
        <a
          key={l.href}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-[14px] leading-5 text-[var(--mj-primary-text)] hover:underline sm:min-h-8"
        >
          {l.label}
        </a>
      ))}
    </div>
  );
}

export function CampaignGroupRow({
  group,
  campaignStatus,
  onApprove,
  onReturn,
}: {
  group: CampaignGroup;
  campaignStatus: string;
  onApprove: (group: CampaignGroup) => void;
  onReturn: (group: CampaignGroup) => void;
}) {
  const status = groupInventoryStatusLabel(group.status);
  const actions = groupRowActions(group.status, campaignStatus);
  const submitted = formatMoment(group.submittedAt);
  const approved = formatMoment(group.approvedAt);

  return (
    <li className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link
            href={`/equipment/inventura/${group.id}`}
            className="inline-flex min-h-11 items-center gap-1 self-start text-[15px] leading-5 font-bold break-words text-[var(--mj-ink)] no-underline hover:underline sm:min-h-0"
          >
            {group.categoryName}
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
          </Link>
          <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-[18px] text-[var(--mj-ink-muted)]">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span>Zodpovídá: {group.responsibleName ?? "neurčeno"}</span>
            <span>{inventoryMethodLabel(group.method)}</span>
          </p>
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[14px] leading-5 tabular-nums text-[var(--mj-ink)]">
            <span>
              Nalezeno {group.found} / {group.expected}
            </span>
            <span>Rozdíly: {group.differences}</span>
          </p>
          {submitted || approved ? (
            <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
              {submitted ? (
                <span>
                  Odevzdáno {submitted}
                  {group.submittedByName ? ` (${group.submittedByName})` : ""}
                </span>
              ) : null}
              {approved ? (
                <span>
                  Schváleno {approved}
                  {group.approvedByName ? ` (${group.approvedByName})` : ""}
                </span>
              ) : null}
            </p>
          ) : null}
          {group.returnedNote ? (
            <p className="m-0 flex items-start gap-1.5 text-[14px] leading-5 text-[var(--mj-ink)]">
              <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0 text-[var(--mj-warning)]" aria-hidden />
              <span>
                <span className="font-bold">
                  {group.status === "in_progress" ? "Vráceno k doplnění:" : "Dříve vráceno s poznámkou:"}
                </span>{" "}
                {group.returnedNote}
              </span>
            </p>
          ) : null}
        </div>
        {actions.canApprove || actions.canReturn ? (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            {actions.canReturn ? (
              <Button className={DIALOG_TOUCH} onClick={() => onReturn(group)}>
                <Undo2 className="h-4 w-4" aria-hidden />
                Vrátit k doplnění…
              </Button>
            ) : null}
            {actions.canApprove ? (
              <Button className={`${DIALOG_TOUCH} border-[color:var(--mj-ink)]`} onClick={() => onApprove(group)}>
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Schválit…
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <ReportLinks links={reportLinks("inventory", group.id, group.status === "approved")} />
    </li>
  );
}
