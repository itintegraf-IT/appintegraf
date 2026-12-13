"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  campaignStatusLabel,
  formatAsOfDate,
  formatMoment,
} from "@/lib/equipment/inventory-campaign-view";
import { Badge } from "../_components/ui/Badge";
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

/*
 * Vzhled (Task 14, vzor Inventarizace): hlavička stránky, seznam v kartě s linkami mezi řádky (celý řádek je
 * odkaz na detail jako dřív), stav jako štítek sady. Jediná červená akce je Založit inventarizaci ve formuláři.
 */
const HEADING = "m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]";
const BOX = "rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)]";

function CampaignRow({ c }: { c: CampaignListItem }) {
  const status = campaignStatusLabel(c.status);
  const started = formatMoment(c.startedAt);
  const closed = formatMoment(c.closedAt);
  return (
    <li>
      <Link
        href={`/equipment/inventarizace/${c.id}`}
        className="flex min-h-14 items-center gap-3 px-4 py-3 text-[var(--mj-ink)] no-underline hover:bg-[var(--mj-surface)]"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="block text-[14px] leading-5 font-bold break-words">{c.name}</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-[18px] tabular-nums text-[var(--mj-ink-muted)]">
            <Badge tone={status.tone}>{status.label}</Badge>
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
        <ChevronRight className="h-5 w-5 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
      </Link>
    </li>
  );
}

export function CampaignListClient({ campaigns, users, currentUserId, defaultName, defaultAsOfDate }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">Inventarizace</h1>
        <p className="m-0 max-w-[80ch] text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">
          Inventarizace majetku k datu: po spuštění dostane každá skupina s majetkem vlastní inventuru, kterou provede
          její zodpovědná osoba. Tady ji sledujete, schvalujete a uzavíráte.
        </p>
      </div>

      <section aria-labelledby="campaigns-heading" className="flex flex-col gap-2">
        <h2 id="campaigns-heading" className={HEADING}>
          Přehled
        </h2>
        {campaigns.length === 0 ? (
          <p className={`m-0 p-4 text-[14px] leading-5 text-[var(--mj-ink-muted)] ${BOX}`}>
            Zatím žádná inventarizace. Založte první níže.
          </p>
        ) : (
          <ul className={`m-0 list-none divide-y divide-[color:var(--mj-line)] overflow-hidden p-0 ${BOX}`}>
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
