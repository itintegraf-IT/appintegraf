"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowDownAZ, ArrowUpAZ, Eye, FileText, LayoutGrid, List, Printer } from "lucide-react";
import type {
  AssignmentSortDir,
  AssignmentSortKey,
  AssignmentView,
} from "@/lib/equipment-assignments-sort";
import { Badge } from "./_components/ui/Badge";
import { Button, buttonClasses } from "./_components/ui/Button";
import { Segmented } from "./_components/ui/Segmented";
import { Select } from "./_components/ui/Select";
import { TBody, TD, TH, THead, TR, Table } from "./_components/ui/Table";

export type PrirazeniRow = {
  id: number;
  userId: number;
  assignedAt: string;
  userName: string;
  userPosition: string | null;
  userDepartment: string | null;
  equipmentId: number;
  equipmentName: string;
  equipmentBrandModel: string;
  serialNumber: string | null;
  categoryName: string | null;
  ageText: string;
  ageFromRecord: boolean;
};

type Props = {
  rows: PrirazeniRow[];
  seeAll: boolean;
  sort: AssignmentSortKey;
  dir: AssignmentSortDir;
  view: AssignmentView;
};

function buildHref(sort: AssignmentSortKey, dir: AssignmentSortDir, view: AssignmentView) {
  const q = new URLSearchParams();
  if (sort !== "predano") q.set("sort", sort);
  if (dir !== (sort === "predano" ? "desc" : "asc")) q.set("dir", dir);
  if (view !== "table") q.set("view", view);
  const s = q.toString();
  return s ? `/equipment/prirazeni?${s}` : "/equipment/prirazeni";
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("cs-CZ");
}

/** Ikonové tlačítko akce (ghost, 32 × 32 px) jako v přehledu evidence; název nese `title` i `aria-label`. */
const ICON_ACTION = buttonClasses(
  { variant: "ghost", size: "sm" },
  "h-8 w-8 px-0 text-[var(--mj-ink-muted)] hover:text-[var(--mj-ink)]",
);

/**
 * Protokoly a detail u přiřazení. Cíle, `target`/`rel` a popisky (`title`) jsou stejné jako před redesignem;
 * přístupné názvy (`aria-label`) zůstávají dnešní texty tlačítek „Předání“, „Vrácení“, „Detail“.
 */
function ProtocolLinks({ row }: { row: PrirazeniRow }) {
  return (
    <div className="flex items-center justify-end gap-0.5 whitespace-nowrap">
      <Link
        href={`/equipment/protokol/predani?assignmentId=${row.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className={ICON_ACTION}
        title="Předávací protokol"
        aria-label="Předání"
      >
        <Printer className="h-4 w-4" aria-hidden />
      </Link>
      <Link
        href={`/equipment/protokol/vraceni?assignmentId=${row.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className={ICON_ACTION}
        title="Protokol o vrácení"
        aria-label="Vrácení"
      >
        <FileText className="h-4 w-4" aria-hidden />
      </Link>
      <Link href={`/equipment/${row.equipmentId}`} className={ICON_ACTION} title="Detail" aria-label="Detail">
        <Eye className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  );
}

function groupByUser(rows: PrirazeniRow[]) {
  const map = new Map<number, PrirazeniRow[]>();
  for (const row of rows) {
    const list = map.get(row.userId) ?? [];
    list.push(row);
    map.set(row.userId, list);
  }
  return [...map.entries()]
    .map(([userId, items]) => ({
      userId,
      userName: items[0]?.userName ?? "—",
      userPosition: items[0]?.userPosition ?? null,
      userDepartment: items[0]?.userDepartment ?? null,
      items,
    }))
    .sort((a, b) => a.userName.localeCompare(b.userName, "cs", { sensitivity: "base" }));
}

/** Název vybavení jako odkaz na kartu položky; dlouhý název se zkrátí s plným textem v `title`. */
function EquipmentNameLink({ row }: { row: PrirazeniRow }) {
  return (
    <Link
      href={`/equipment/${row.equipmentId}`}
      title={row.equipmentName}
      className="block truncate font-bold text-[var(--mj-ink)] no-underline hover:underline"
    >
      {row.equipmentName}
    </Link>
  );
}

/** Prázdný stav (karta se ztlumeným textem) jako v přehledu evidence. */
function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-10 text-center text-[var(--mj-ink-muted)]">
      {children}
    </div>
  );
}

const MUTED_LINE = "m-0 truncate text-[12px] leading-4 text-[var(--mj-ink-muted)]";

export function EquipmentPrirazeniClient({ rows, seeAll, sort, dir, view }: Props) {
  const router = useRouter();

  const navigate = (nextSort: AssignmentSortKey, nextDir: AssignmentSortDir, nextView: AssignmentView) => {
    router.push(buildHref(nextSort, nextDir, nextView));
  };

  const toggleDir = () => {
    navigate(sort, dir === "asc" ? "desc" : "asc", view);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-[13px] leading-[18px] tabular-nums text-[var(--mj-ink-muted)]">
          Aktivních přiřazení: <strong className="text-[var(--mj-ink)]">{rows.length}</strong>
        </p>
        {seeAll ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-[13px] leading-[18px] text-[var(--mj-ink-muted)]">
              <span className="font-bold" aria-hidden="true">
                Řadit podle:
              </span>
              <div className="w-44">
                <Select
                  aria-label="Řadit podle"
                  value={sort}
                  onChange={(value) => {
                    const next = value as AssignmentSortKey;
                    const defaultDir: AssignmentSortDir = next === "predano" ? "desc" : "asc";
                    navigate(next, defaultDir, view);
                  }}
                  options={[
                    { value: "predano", label: "Datum předání" },
                    { value: "jmeno", label: "Zaměstnanec" },
                    { value: "nazev", label: "Název" },
                    { value: "skupina", label: "Kategorie" },
                  ]}
                />
              </div>
            </div>
            <Button onClick={toggleDir} title={dir === "asc" ? "Vzestupně" : "Sestupně"}>
              {dir === "asc" ? <ArrowUpAZ className="h-4 w-4" aria-hidden /> : <ArrowDownAZ className="h-4 w-4" aria-hidden />}
              {dir === "asc" ? "Vzestupně" : "Sestupně"}
            </Button>
            <Segmented
              ariaLabel="Zobrazení"
              onSelect={(value) => navigate(sort, dir, value as AssignmentView)}
              items={[
                { value: "table", label: "Seznam", active: view === "table", icon: <List className="h-4 w-4" aria-hidden /> },
                { value: "cards", label: "Karty", active: view === "cards", icon: <LayoutGrid className="h-4 w-4" aria-hidden /> },
              ]}
            />
          </div>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState>Žádná aktivní přiřazení – veškerý majetek je na skladě.</EmptyState>
      ) : seeAll && view === "cards" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {groupByUser(rows).map((group) => (
            <section
              key={group.userId}
              className="min-w-0 overflow-hidden rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)]"
            >
              <div className="border-b border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] px-4 py-3">
                <h3 className="m-0 text-[15px] leading-[22px] font-bold text-[var(--mj-ink)]">{group.userName}</h3>
                <p className="m-0 text-[13px] leading-[18px] text-[var(--mj-ink-muted)]">
                  {[group.userPosition, group.userDepartment].filter(Boolean).join(" · ") || "—"}
                </p>
                <p className="m-0 mt-1 text-[12px] leading-4 tabular-nums text-[var(--mj-ink-muted)]">
                  {group.items.length}{" "}
                  {group.items.length === 1 ? "položka" : group.items.length < 5 ? "položky" : "položek"}
                </p>
              </div>
              <ul className="m-0 list-none p-0">
                {group.items.map((row) => (
                  <li key={row.id} className="border-b border-[color:var(--mj-line)] px-4 py-3 last:border-b-0">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <EquipmentNameLink row={row} />
                        {row.equipmentBrandModel ? <p className={MUTED_LINE}>{row.equipmentBrandModel}</p> : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                          {row.categoryName ? <Badge tone="neutral">{row.categoryName}</Badge> : null}
                          <span className="font-mono">S/N: {row.serialNumber ?? "—"}</span>
                          <span>Stáří: {row.ageText}</span>
                          <span className="tabular-nums">Předáno: {formatDate(row.assignedAt)}</span>
                        </div>
                      </div>
                      <ProtocolLinks row={row} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Table dense aria-label="Aktivní přiřazení">
          <THead>
            <TR>
              <TH className="w-[22%] min-w-[12rem]">Zaměstnanec</TH>
              <TH className="w-[28%] min-w-[14rem]">Vybavení</TH>
              {seeAll ? <TH>Kategorie</TH> : null}
              <TH>Sériové č.</TH>
              <TH>Stáří</TH>
              <TH numeric>Předáno</TH>
              <TH className="text-right">Protokoly</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.id}>
                <TD className="max-w-0">
                  <div className="truncate font-bold" title={row.userName}>
                    {row.userName}
                  </div>
                  {row.userPosition ? (
                    <div className={MUTED_LINE} title={row.userPosition}>
                      {row.userPosition}
                    </div>
                  ) : null}
                  {row.userDepartment ? (
                    <div className={MUTED_LINE} title={row.userDepartment}>
                      {row.userDepartment}
                    </div>
                  ) : null}
                </TD>
                <TD className="max-w-0">
                  <EquipmentNameLink row={row} />
                  {row.equipmentBrandModel ? (
                    <div className={MUTED_LINE} title={row.equipmentBrandModel}>
                      {row.equipmentBrandModel}
                    </div>
                  ) : null}
                </TD>
                {seeAll ? <TD>{row.categoryName ?? "—"}</TD> : null}
                <TD className="font-mono text-[13px] whitespace-nowrap">{row.serialNumber ?? "—"}</TD>
                <TD>
                  <div className="flex flex-col gap-0.5">
                    <span className="whitespace-nowrap">{row.ageText}</span>
                    {row.ageFromRecord ? (
                      <span className="text-[12px] leading-4 text-[var(--mj-ink-muted)]">od zápisu</span>
                    ) : null}
                  </div>
                </TD>
                <TD numeric className="whitespace-nowrap">
                  {formatDate(row.assignedAt)}
                </TD>
                <TD>
                  <ProtocolLinks row={row} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
