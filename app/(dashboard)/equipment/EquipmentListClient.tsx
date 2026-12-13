"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  LayoutGrid,
  List,
  MapPin,
  Printer,
  QrCode,
  Search,
  UserPlus,
} from "lucide-react";
import type {
  EquipmentListSortDir,
  EquipmentListSortKey,
  EquipmentListView,
} from "@/lib/equipment-list-sort";
import { formatEquipmentPrice } from "@/lib/equipment/format-price";
import { EquipmentTableActions } from "./EquipmentTableActions";
import { LabelPrintDialog } from "./_components/LabelPrintDialog";
import { equipmentStatusTone } from "./_components/status-tone";
import { Badge } from "./_components/ui/Badge";
import { Button, ButtonLink } from "./_components/ui/Button";
import { Input } from "./_components/ui/Field";
import { Segmented } from "./_components/ui/Segmented";
import { Select } from "./_components/ui/Select";
import { Table, TBody, TD, TH, THead, TR } from "./_components/ui/Table";
import { labelsCountLabel } from "@/lib/equipment/label-text";
import { isEquipmentAssignedStatus } from "@/lib/equipment-status";
import {
  EquipmentFilterCombobox,
  normalizeEquipmentSearch,
} from "./_components/EquipmentFilterCombobox";
import { askSendEquipmentMovementNotify } from "@/lib/equipment/ask-send-notify";

export type EquipmentListRow = {
  id: number;
  name: string;
  brandModel: string;
  serialNumber: string | null;
  assetTag: string | null;
  location: string | null;
  categoryName: string | null;
  responsibleName: string | null;
  status: string | null;
  quantity?: number | null;
  assignedToName: string | null;
  assignedToUserId: number | null;
  assignmentId: number | null;
  purchaseDate: string | null;
  purchasePrice: number | null;
  ageText: string;
  ageFromRecord: boolean;
};

type RoomOpt = { id: number; name: string; code: string };
type UserOpt = { id: number; first_name: string; last_name: string };

type Props = {
  rows: EquipmentListRow[];
  sort: EquipmentListSortKey;
  dir: EquipmentListSortDir;
  view: EquipmentListView;
  unassigned?: boolean;
  noHolder?: boolean;
  canEdit: boolean;
  canAssign: boolean;
};

function buildHref(
  sort: EquipmentListSortKey,
  dir: EquipmentListSortDir,
  view: EquipmentListView,
  opts?: { unassigned?: boolean; noHolder?: boolean }
) {
  const q = new URLSearchParams();
  q.set("scope", "all");
  if (sort !== "zapis") q.set("sort", sort);
  if (dir !== (sort === "zapis" ? "desc" : "asc")) q.set("dir", dir);
  if (view !== "table") q.set("view", view);
  if (opts?.unassigned) q.set("unassigned", "1");
  if (opts?.noHolder) q.set("no_holder", "1");
  return `/equipment?${q.toString()}`;
}

function formatDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("cs-CZ") : "-";
}

function personLabel(u: UserOpt) {
  return `${u.last_name} ${u.first_name}`.trim();
}

const RESPONSIBLE_NONE = "__none__";

/** Nativní zaškrtávátko v barvě textu (neutrální, ne červené); fokus kreslí téma. */
const CHECKBOX = "h-4 w-4 cursor-pointer accent-[var(--mj-ink)]";

function rowMatchesSearch(row: EquipmentListRow, q: string): boolean {
  if (!q) return true;
  const hay = [
    row.name,
    row.assetTag,
    row.serialNumber,
    row.brandModel,
    row.categoryName,
    row.responsibleName,
    row.assignedToName,
    row.status,
    row.location,
  ]
    .filter(Boolean)
    .map((s) => normalizeEquipmentSearch(String(s)))
    .join(" ");
  return hay.includes(q);
}

function groupByUser(rows: EquipmentListRow[]) {
  const map = new Map<string, EquipmentListRow[]>();
  for (const row of rows) {
    const key = row.assignedToUserId != null ? String(row.assignedToUserId) : "__none__";
    const list = map.get(key) ?? [];
    list.push(row);
    map.set(key, list);
  }
  return [...map.entries()]
    .map(([key, items]) => ({
      key,
      userName: key === "__none__" ? "Nepřiřazeno" : items[0]?.assignedToName ?? "—",
      items,
    }))
    .sort((a, b) => {
      if (a.key === "__none__") return 1;
      if (b.key === "__none__") return -1;
      return a.userName.localeCompare(b.userName, "cs", { sensitivity: "base" });
    });
}

export function EquipmentListClient({
  rows,
  sort,
  dir,
  view,
  unassigned = false,
  noHolder = false,
  canEdit,
  canAssign,
}: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<number[]>([]);
  const [rooms, setRooms] = useState<RoomOpt[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [toRoom, setToRoom] = useState("");
  const [toUser, setToUser] = useState("");
  const [busy, setBusy] = useState<"room" | "user" | null>(null);
  /** ID položek v otevřeném dialogu tisku štítků (null = zavřený). */
  const [labelIds, setLabelIds] = useState<number[] | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [responsibleFilter, setResponsibleFilter] = useState("");

  useEffect(() => {
    setSelected([]);
  }, [rows]);

  useEffect(() => {
    fetch("/api/equipment/rooms")
      .then((r) => r.json())
      .then((d) => setRooms(Array.isArray(d) ? d : []))
      .catch(() => undefined);
    if (canAssign) {
      fetch("/api/equipment/users")
        .then((r) => r.json())
        .then((d) => setUsers(Array.isArray(d) ? d : []))
        .catch(() => undefined);
    }
  }, [canAssign]);

  const categoryOptions = useMemo(() => {
    const names = [...new Set(rows.map((r) => r.categoryName).filter((n): n is string => !!n))];
    names.sort((a, b) => a.localeCompare(b, "cs", { sensitivity: "base" }));
    return names.map((name) => ({ value: name, label: name }));
  }, [rows]);

  const responsibleOptions = useMemo(() => {
    const names = [
      ...new Set(rows.map((r) => r.responsibleName).filter((n): n is string => !!n)),
    ];
    names.sort((a, b) => a.localeCompare(b, "cs", { sensitivity: "base" }));
    const opts = names.map((name) => ({ value: name, label: name }));
    if (rows.some((r) => !r.responsibleName)) {
      opts.push({ value: RESPONSIBLE_NONE, label: "— Bez zodpovědné osoby —" });
    }
    return opts;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = normalizeEquipmentSearch(search);
    return rows.filter((row) => {
      if (!rowMatchesSearch(row, q)) return false;
      if (categoryFilter && row.categoryName !== categoryFilter) return false;
      if (responsibleFilter === RESPONSIBLE_NONE && row.responsibleName) return false;
      if (
        responsibleFilter &&
        responsibleFilter !== RESPONSIBLE_NONE &&
        row.responsibleName !== responsibleFilter
      ) {
        return false;
      }
      return true;
    });
  }, [rows, search, categoryFilter, responsibleFilter]);

  const filtersActive = Boolean(search.trim() || categoryFilter || responsibleFilter);
  const visibleIds = useMemo(() => filteredRows.map((r) => r.id), [filteredRows]);
  // Hromadné akce i tisk jen nad vybranými, které jsou vidět — skryté filtrem by se přibalily
  // bez vědomí uživatele (přesun, přiřazení i štítky).
  const visibleSelected = useMemo(() => selected.filter((id) => visibleIds.includes(id)), [selected, visibleIds]);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));

  const navigate = (nextSort: EquipmentListSortKey, nextDir: EquipmentListSortDir, nextView: EquipmentListView) => {
    router.push(buildHref(nextSort, nextDir, nextView, { unassigned, noHolder }));
  };

  const toggle = (id: number) => {
    setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const toggleAll = () => {
    setSelected(allSelected ? [] : visibleIds);
  };

  const placeToRoom = async () => {
    if (visibleSelected.length === 0 || !toRoom) return;
    const notify = askSendEquipmentMovementNotify();
    setErr("");
    setMsg("");
    setBusy("room");
    try {
      const res = await fetch("/api/equipment/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          equipment_ids: visibleSelected,
          to_room_id: parseInt(toRoom, 10),
          notify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error ?? "Přesun se nezdařil");
        return;
      }
      setMsg(`Umístěno ${data.results?.length ?? visibleSelected.length} položek.`);
      setSelected([]);
      router.refresh();
    } catch {
      setErr("Přesun se nezdařil");
    } finally {
      setBusy(null);
    }
  };

  const assignHolder = async () => {
    if (visibleSelected.length === 0 || !toUser) return;
    const notify = askSendEquipmentMovementNotify();
    setErr("");
    setMsg("");
    setBusy("user");
    try {
      const res = await fetch("/api/equipment/assign-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          equipment_ids: visibleSelected,
          user_id: parseInt(toUser, 10),
          notify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error ?? "Přiřazení se nezdařilo");
        return;
      }
      const extra = Array.isArray(data.errors) && data.errors.length ? ` (${data.errors.length} chyb)` : "";
      setMsg(`Přiřazeno držiteli: ${data.assigned ?? 0}${extra}`);
      if (data.errors?.length) setErr(data.errors.slice(0, 5).join("; "));
      setSelected([]);
      router.refresh();
    } catch {
      setErr("Přiřazení se nezdařilo");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-[300px] max-w-full">
          <span className="sr-only">Hledat</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[var(--mj-ink-muted)]"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="název, inv. číslo, S/N…"
            className="h-8 pl-8 text-[14px] leading-5"
          />
        </label>
        <span className="flex-1" />
        <ButtonLink href="/equipment/scan" size="sm">
          <QrCode className="h-4 w-4" aria-hidden />
          {unassigned ? "Spárovat s místností" : "Skenovat a spárovat"}
        </ButtonLink>
        <div className="flex items-center gap-2 text-[13px] leading-[18px] text-[var(--mj-ink-muted)]">
          <span className="font-bold" aria-hidden="true">
            Řadit podle:
          </span>
          <div className="w-44">
            <Select
              aria-label="Řadit podle"
              value={sort}
              onChange={(value) => {
                const next = value as EquipmentListSortKey;
                const defaultDir: EquipmentListSortDir = next === "zapis" ? "desc" : "asc";
                navigate(next, defaultDir, view);
              }}
              options={[
                { value: "zapis", label: "Zápis (ID)" },
                { value: "nazev", label: "Název" },
                { value: "znacka", label: "Značka / Model" },
                { value: "kategorie", label: "Kategorie" },
                { value: "uzivatel", label: "Uživatel" },
              ]}
            />
          </div>
        </div>
        <Button
          size="sm"
          onClick={() => navigate(sort, dir === "asc" ? "desc" : "asc", view)}
          title={dir === "asc" ? "Vzestupně" : "Sestupně"}
        >
          {dir === "asc" ? <ArrowUpAZ className="h-4 w-4" aria-hidden /> : <ArrowDownAZ className="h-4 w-4" aria-hidden />}
          {dir === "asc" ? "Vzestupně" : "Sestupně"}
        </Button>
        <Segmented
          ariaLabel="Zobrazení"
          onSelect={(value) => navigate(sort, dir, value as EquipmentListView)}
          items={[
            { value: "table", label: "Seznam", active: view === "table", icon: <List className="h-4 w-4" aria-hidden /> },
            { value: "cards", label: "Karty", active: view === "cards", icon: <LayoutGrid className="h-4 w-4" aria-hidden /> },
          ]}
        />
      </div>

      {canEdit || canAssign ? (
        <div className="flex flex-col gap-2 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-[14px] leading-5 font-bold text-[var(--mj-ink)]">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} className={CHECKBOX} />
              Vybrat vše
            </label>
            <p className="m-0 text-[13px] leading-[18px] tabular-nums text-[var(--mj-ink-muted)]">
              Položek vybavení: <strong className="text-[var(--mj-ink)]">{rows.length}</strong>
              {filtersActive ? (
                <>
                  {" "}
                  · zobrazeno <strong className="text-[var(--mj-ink)]">{filteredRows.length}</strong>
                </>
              ) : null}
              {visibleSelected.length > 0 ? (
                <>
                  {" "}
                  · vybráno <strong className="text-[var(--mj-ink)]">{visibleSelected.length}</strong>
                </>
              ) : null}
            </p>
            <span className="flex-1" />
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-56">
                <Select
                  aria-label="Místnost"
                  value={toRoom}
                  onChange={setToRoom}
                  allLabel="Místnost…"
                  options={rooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
                />
              </div>
              <Button
                size="sm"
                disabled={visibleSelected.length === 0 || !toRoom || busy != null}
                onClick={() => void placeToRoom()}
              >
                <MapPin className="h-4 w-4" aria-hidden />
                {busy === "room" ? "Umísťuji…" : "Umístit do místnosti"}
              </Button>
            </div>
            {canAssign ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-56">
                  <Select
                    aria-label="Držitel"
                    value={toUser}
                    onChange={setToUser}
                    allLabel="Držitel…"
                    options={users.map((u) => ({ value: String(u.id), label: personLabel(u) }))}
                  />
                </div>
                <Button
                  size="sm"
                  disabled={visibleSelected.length === 0 || !toUser || busy != null}
                  onClick={() => void assignHolder()}
                >
                  <UserPlus className="h-4 w-4" aria-hidden />
                  {busy === "user" ? "Přiřazuji…" : "Přiřadit držiteli"}
                </Button>
              </div>
            ) : null}
            <Button
              size="sm"
              disabled={visibleSelected.length === 0 || busy != null}
              onClick={() => setLabelIds(visibleSelected)}
            >
              <Printer className="h-4 w-4" aria-hidden />
              Tisk štítků
            </Button>
          </div>
          {msg ? <p className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-success)]">{msg}</p> : null}
          {err ? <p className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-danger)]">{err}</p> : null}
        </div>
      ) : null}

      {view === "cards" && rows.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] leading-[18px] font-bold text-[var(--mj-ink-muted)]">Filtry:</span>
          <EquipmentFilterCombobox
            options={categoryOptions}
            value={categoryFilter}
            onChange={setCategoryFilter}
            placeholder="Skupina…"
          />
          <EquipmentFilterCombobox
            options={responsibleOptions}
            value={responsibleFilter}
            onChange={setResponsibleFilter}
            placeholder="Osoba…"
          />
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState>Žádné vybavení</EmptyState>
      ) : filteredRows.length === 0 ? (
        <EmptyState>Žádné položky neodpovídají hledání nebo filtru.</EmptyState>
      ) : view === "cards" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {groupByUser(filteredRows).map((group) => (
            <section
              key={group.key}
              className="min-w-0 overflow-hidden rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)]"
            >
              <div className="border-b border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] px-4 py-3">
                <h3 className="m-0 text-[15px] leading-[22px] font-bold text-[var(--mj-ink)]">{group.userName}</h3>
                <p className="m-0 mt-1 text-[12px] leading-4 tabular-nums text-[var(--mj-ink-muted)]">
                  {group.items.length}{" "}
                  {group.items.length === 1 ? "položka" : group.items.length < 5 ? "položky" : "položek"}
                </p>
              </div>
              <ul className="m-0 list-none p-0">
                {group.items.map((row) => (
                  <li
                    key={row.id}
                    data-selected={selected.includes(row.id) ? "true" : undefined}
                    className="border-b border-[color:var(--mj-line)] px-4 py-3 last:border-b-0 data-[selected=true]:bg-[var(--mj-primary-soft)]"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 items-start gap-2">
                        <input
                          type="checkbox"
                          className={`mt-1 ${CHECKBOX}`}
                          aria-label={`Vybrat ${row.name}`}
                          checked={selected.includes(row.id)}
                          onChange={() => toggle(row.id)}
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/equipment/${row.id}`}
                            title={row.name}
                            className="block truncate font-bold text-[var(--mj-ink)] no-underline hover:underline"
                          >
                            {row.name}
                            {row.quantity != null && row.quantity > 1 ? (
                              <span className="ml-2 text-[12px] font-normal tabular-nums text-[var(--mj-ink-muted)]">
                                Ks: {row.quantity}
                              </span>
                            ) : null}
                          </Link>
                          {row.assetTag ? (
                            <p className="m-0 font-mono text-[12px] leading-4 text-[var(--mj-ink-muted)]">Inv. {row.assetTag}</p>
                          ) : null}
                          {row.brandModel ? (
                            <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">{row.brandModel}</p>
                          ) : null}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                            {row.categoryName ? <Badge tone="neutral">{row.categoryName}</Badge> : null}
                            <span>Zodp.: {row.responsibleName ?? "—"}</span>
                            <span className="font-mono">S/N: {row.serialNumber ?? "—"}</span>
                            <Badge tone={equipmentStatusTone(row.status)}>{row.status ?? "—"}</Badge>
                            <span>Stáří: {row.ageText}</span>
                            <span className="tabular-nums">Nákup: {formatDate(row.purchaseDate)}</span>
                            <span className="whitespace-nowrap tabular-nums">Cena: {formatEquipmentPrice(row.purchasePrice)}</span>
                          </div>
                        </div>
                      </div>
                      <EquipmentTableActions
                        equipmentId={row.id}
                        assignmentId={row.assignmentId}
                        canEdit={canEdit}
                        canAssign={canAssign}
                        onPrintLabel={() => setLabelIds([row.id])}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Table dense aria-label="Vybavení">
          <THead>
            <TR>
              <TH className="w-10">
                <input
                  type="checkbox"
                  aria-label="Vybrat vše"
                  checked={allSelected}
                  onChange={toggleAll}
                  className={CHECKBOX}
                />
              </TH>
              <TH className="w-[22%] min-w-[14rem]">Název</TH>
              <TH>Inv. číslo</TH>
              <TH className="min-w-[9rem]">Značka / Model</TH>
              <TH>Sériové č.</TH>
              <TH className="align-top">
                <div className="flex flex-col gap-1.5">
                  <span>Kategorie</span>
                  <EquipmentFilterCombobox
                    options={categoryOptions}
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    placeholder="Skupina…"
                  />
                </div>
              </TH>
              <TH className="align-top">
                <div className="flex flex-col gap-1.5">
                  <span>Zodpovědná osoba</span>
                  <EquipmentFilterCombobox
                    options={responsibleOptions}
                    value={responsibleFilter}
                    onChange={setResponsibleFilter}
                    placeholder="Osoba…"
                  />
                </div>
              </TH>
              <TH>Status</TH>
              <TH numeric>Nákup</TH>
              <TH numeric>Cena</TH>
              <TH>Stáří</TH>
              <TH numeric>Akce</TH>
            </TR>
          </THead>
          <TBody>
            {filteredRows.map((row) => {
              const isSelected = selected.includes(row.id);
              return (
                <TR key={row.id} aria-selected={isSelected ? true : undefined}>
                  <TD>
                    <input
                      type="checkbox"
                      aria-label={`Vybrat ${row.name}`}
                      checked={isSelected}
                      onChange={() => toggle(row.id)}
                      className={CHECKBOX}
                    />
                  </TD>
                  <TD truncate>
                    <Link
                      href={`/equipment/${row.id}`}
                      className="font-bold text-[var(--mj-ink)] no-underline hover:underline"
                    >
                      {row.name}
                    </Link>
                    {row.quantity != null && row.quantity > 1 ? (
                      <span className="ml-2 text-[12px] font-normal tabular-nums text-[var(--mj-ink-muted)]">
                        Ks: {row.quantity}
                      </span>
                    ) : null}
                  </TD>
                  <TD className="font-mono text-[13px] whitespace-nowrap">{row.assetTag ?? "—"}</TD>
                  <TD truncate>{row.brandModel || "-"}</TD>
                  <TD className="font-mono text-[13px] whitespace-nowrap">{row.serialNumber ?? "-"}</TD>
                  <TD>{row.categoryName ?? "-"}</TD>
                  <TD>{row.responsibleName ?? "—"}</TD>
                  <TD>
                    <div className="flex flex-col items-start gap-0.5">
                      <Badge tone={equipmentStatusTone(row.status)}>{row.status ?? "-"}</Badge>
                      {row.assignedToName || isEquipmentAssignedStatus(row.status) ? (
                        <span className="max-w-[14rem] text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                          Držitel: <span className="text-[var(--mj-ink)]">{row.assignedToName ?? "—"}</span>
                        </span>
                      ) : null}
                    </div>
                  </TD>
                  <TD numeric className="whitespace-nowrap">
                    {formatDate(row.purchaseDate)}
                  </TD>
                  <TD numeric className="font-bold whitespace-nowrap">
                    {formatEquipmentPrice(row.purchasePrice)}
                  </TD>
                  <TD>
                    <div className="flex flex-col gap-0.5">
                      <span className="whitespace-nowrap">{row.ageText}</span>
                      {row.ageFromRecord ? (
                        <span className="text-[12px] leading-4 text-[var(--mj-ink-muted)]">od zápisu (chybí nákup)</span>
                      ) : null}
                    </div>
                  </TD>
                  <TD>
                    <EquipmentTableActions
                      equipmentId={row.id}
                      assignmentId={row.assignmentId}
                      canEdit={canEdit}
                      canAssign={canAssign}
                      onPrintLabel={() => setLabelIds([row.id])}
                    />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
      <LabelPrintDialog
        open={labelIds != null}
        kind="item"
        ids={labelIds ?? []}
        canConfirm={canEdit || canAssign}
        onClose={() => setLabelIds(null)}
        onConfirmed={(_ids, updated) => {
          setErr("");
          setMsg(`Označeno jako vytištěné: ${labelsCountLabel(updated)}.`);
          router.refresh();
        }}
      />
    </div>
  );
}

/** Prázdný stav seznamu (karta se ztlumeným textem). */
function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-10 text-center text-[var(--mj-ink-muted)]">
      {children}
    </div>
  );
}
