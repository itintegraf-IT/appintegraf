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
import { ToneIcon, primaryButton, secondaryButton } from "../../inventura/[id]/FieldUi";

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
      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      {links.map((l) => (
        <a
          key={l.href}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-sm text-primary hover:underline sm:min-h-8"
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
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 space-y-1">
          <Link
            href={`/equipment/inventura/${group.id}`}
            className="inline-flex min-h-11 items-center gap-1 font-medium break-words text-primary hover:underline sm:min-h-0"
          >
            {group.categoryName}
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
          </Link>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <ToneIcon tone={status.tone} />
              {status.label}
            </span>
            <span>Zodpovídá: {group.responsibleName ?? "neurčeno"}</span>
            <span>{inventoryMethodLabel(group.method)}</span>
          </p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span>
              Nalezeno {group.found} / {group.expected}
            </span>
            <span>Rozdíly: {group.differences}</span>
          </p>
          {submitted || approved ? (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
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
            <p className="flex items-start gap-1.5 text-sm">
              <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                <span className="font-medium">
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
              <button type="button" className={secondaryButton} onClick={() => onReturn(group)}>
                <Undo2 className="h-4 w-4" aria-hidden />
                Vrátit k doplnění…
              </button>
            ) : null}
            {actions.canApprove ? (
              <button type="button" className={primaryButton} onClick={() => onApprove(group)}>
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Schválit…
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <ReportLinks links={reportLinks("inventory", group.id, group.status === "approved")} />
    </li>
  );
}
