"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  campaignStatusLabel,
  formatAsOfDate,
  formatMoment,
} from "@/lib/equipment/inventory-campaign-view";
import { ToneIcon } from "../inventura/[id]/FieldUi";
import { CampaignCreateForm, type ManagerOption } from "./CampaignCreateForm";

export type CampaignListItem = {
  id: number;
  name: string;
  /** YYYY-MM-DD */
  asOfDate: string;
  status: string;
  managerName: string;
  startedAt: string | null;
  closedAt: string | null;
  /** Inventury skupin celkem / z nich schválené. */
  groups: number;
  approved: number;
};

type Props = {
  campaigns: CampaignListItem[];
  users: ManagerOption[];
  currentUserId: number;
  defaultName: string;
  defaultAsOfDate: string;
};

function CampaignRow({ c }: { c: CampaignListItem }) {
  const status = campaignStatusLabel(c.status);
  const started = formatMoment(c.startedAt);
  const closed = formatMoment(c.closedAt);
  return (
    <li>
      <Link
        href={`/equipment/inventarizace/${c.id}`}
        className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-muted"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block font-medium break-words">{c.name}</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <ToneIcon tone={status.tone} />
              {status.label}
            </span>
            <span>k datu {formatAsOfDate(c.asOfDate)}</span>
            <span>Odpovídá: {c.managerName}</span>
            {c.groups > 0 ? (
              <span>
                Schváleno {c.approved} / {c.groups} skupin
              </span>
            ) : null}
            {closed ? <span>Uzavřeno {closed}</span> : started ? <span>Zahájeno {started}</span> : null}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

export function CampaignListClient({ campaigns, users, currentUserId, defaultName, defaultAsOfDate }: Props) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Inventarizace</h1>
        <p className="text-muted-foreground">
          Inventarizace majetku k datu: po spuštění dostane každá skupina s majetkem vlastní inventuru, kterou provede
          její zodpovědná osoba. Tady ji sledujete, schvalujete a uzavíráte.
        </p>
      </div>

      <section aria-labelledby="campaigns-heading" className="space-y-2">
        <h2 id="campaigns-heading" className="text-lg font-semibold">
          Přehled
        </h2>
        {campaigns.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Zatím žádná inventarizace. Založte první níže.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {campaigns.map((c) => (
              <CampaignRow key={c.id} c={c} />
            ))}
          </ul>
        )}
      </section>

      <CampaignCreateForm
        users={users}
        currentUserId={currentUserId}
        defaultName={defaultName}
        defaultAsOfDate={defaultAsOfDate}
      />
    </div>
  );
}
