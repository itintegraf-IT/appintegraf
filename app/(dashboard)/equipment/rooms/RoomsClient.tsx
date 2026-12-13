"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, LayoutGrid, Map as MapIcon, Plus, Printer, Search } from "lucide-react";
import { normalizeEquipmentSearch } from "../_components/EquipmentFilterCombobox";
import { LabelPrintDialog } from "../_components/LabelPrintDialog";
import { Badge } from "../_components/ui/Badge";
import { Button, ButtonLink } from "../_components/ui/Button";
import { Card } from "../_components/ui/Card";
import { Field, Input } from "../_components/ui/Field";
import { Table, TBody, TD, TH, THead, TR } from "../_components/ui/Table";
import { RoomRowActions } from "./RoomRowActions";
import { labelsCountLabel } from "@/lib/equipment/label-text";
import { roomNeedsLabel } from "@/lib/equipment/label-filters";

type Room = {
  id: number;
  name: string;
  code: string;
  building: string | null;
  floor: string | null;
  qr_code: string;
  is_active: boolean;
  label_printed_at: string | null;
  _count?: { equipment_items: number };
};

const emptyForm = { name: "", code: "", building: "", floor: "" };

/** Zaškrtávátko výběru řádku (jako v přehledu evidence): barva textu, ne červená. */
const CHECKBOX = "h-4 w-4 cursor-pointer accent-[var(--mj-ink)]";

export default function RoomsClient({ canManageRegister }: { canManageRegister: boolean }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Room | null>(null);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [onlyWithoutLabel, setOnlyWithoutLabel] = useState(false);
  /** ID místností v otevřeném dialogu tisku štítků (null = zavřený). */
  const [labelIds, setLabelIds] = useState<number[] | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const r = await fetch("/api/equipment/rooms?all=1");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(typeof d.error === "string" ? d.error : "Chyba načítání místností");
        setRooms([]);
        return;
      }
      setRooms(Array.isArray(d) ? d : []);
    } catch {
      setError("Chyba načítání místností");
      setRooms([]);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const resetForm = () => {
    setEditing(null);
    setForm(emptyForm);
  };

  const startEdit = (r: Room) => {
    setError("");
    setOkMsg("");
    setEditing(r);
    setForm({
      name: r.name,
      code: r.code,
      building: r.building ?? "",
      floor: r.floor ?? "",
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const save = async () => {
    setError("");
    setOkMsg("");
    const name = form.name.trim();
    const code = form.code.trim().toUpperCase();
    if (!name || !code) {
      setError("Název a kód jsou povinné.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        editing ? `/api/equipment/rooms/${editing.id}` : "/api/equipment/rooms",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            code,
            building: form.building.trim() || null,
            floor: form.floor.trim() || null,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? `Chyba (${res.status})`);
        return;
      }
      setOkMsg(editing ? "Místnost upravena." : "Místnost vytvořena.");
      resetForm();
      await load();
    } catch {
      setError(editing ? "Chyba při ukládání" : "Síťová chyba při vytváření místnosti");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r: Room) => {
    const itemCount = r._count?.equipment_items ?? 0;
    if (itemCount > 0) {
      if (
        !window.confirm(
          `Místnost „${r.name}“ obsahuje ${itemCount} položek a nelze ji smazat. Chcete ji deaktivovat?`
        )
      ) {
        return;
      }
      setError("");
      setOkMsg("");
      const res = await fetch(`/api/equipment/rooms/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Chyba deaktivace");
        return;
      }
      setOkMsg("Místnost deaktivována.");
      if (editing?.id === r.id) resetForm();
      await load();
      return;
    }

    if (!window.confirm(`Opravdu smazat místnost „${r.name}“ (${r.code})?`)) return;

    setError("");
    setOkMsg("");
    const res = await fetch(`/api/equipment/rooms/${r.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Chyba mazání");
      return;
    }
    setOkMsg(data.deactivated ? "Místnost deaktivována (má historii přesunů nebo inventury)." : "Místnost smazána.");
    if (editing?.id === r.id) resetForm();
    await load();
  };

  const reactivate = async (r: Room) => {
    setError("");
    setOkMsg("");
    const res = await fetch(`/api/equipment/rooms/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Chyba obnovení");
      return;
    }
    setOkMsg("Místnost obnovena.");
    await load();
  };

  const filteredRooms = useMemo(() => {
    const q = normalizeEquipmentSearch(search);
    const base = onlyWithoutLabel ? rooms.filter((r) => roomNeedsLabel(r)) : rooms;
    if (!q) return base;
    return base.filter((r) => {
      const hay = [r.code, r.name, r.building, r.floor]
        .filter(Boolean)
        .map((s) => normalizeEquipmentSearch(String(s)))
        .join(" ");
      return hay.includes(q);
    });
  }, [rooms, search, onlyWithoutLabel]);

  const filteredIds = useMemo(() => filteredRooms.map((r) => r.id), [filteredRooms]);
  // Tiskne se jen to, co je vybrané a zároveň vidět — skryté filtrem by se přibalilo bez vědomí uživatele.
  const visibleSelected = useMemo(() => selected.filter((id) => filteredIds.includes(id)), [selected, filteredIds]);
  const allSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selected.includes(id));

  const toggleAll = () => {
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelected((prev) => [...new Set([...prev, ...filteredIds])]);
    }
  };

  const toggleOne = (id: number) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">Místnosti</h1>
          <p className="m-0 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">Evidence místností a QR štítky</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink href="/equipment/settings/labels">
            <LayoutGrid className="h-4 w-4" aria-hidden />
            Mřížka A4
          </ButtonLink>
          <ButtonLink href="/equipment/plan">
            <MapIcon className="h-4 w-4" aria-hidden />
            Půdorys
          </ButtonLink>
          <ButtonLink href="/equipment">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Zpět
          </ButtonLink>
        </div>
      </div>

      {error ? (
        <p role="alert" className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-danger)]">
          {error}
        </p>
      ) : null}
      {okMsg ? (
        <p role="status" className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-success)]">
          {okMsg}
        </p>
      ) : null}

      <div ref={formRef}>
        <Card title={editing ? "Upravit místnost" : "Nová místnost"}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Název" htmlFor="room-name">
              <Input
                placeholder="Název"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Kód" htmlFor="room-code">
              <Input
                className="font-mono uppercase"
                placeholder="Kód (např. A-205)"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </Field>
            <Field label="Budova" htmlFor="room-building">
              <Input
                placeholder="Budova"
                value={form.building}
                onChange={(e) => setForm({ ...form, building: e.target.value })}
              />
            </Field>
            <Field label="Patro" htmlFor="room-floor">
              <Input
                placeholder="Patro"
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: e.target.value })}
              />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={saving}
              aria-busy={saving ? true : undefined}
              onClick={() => void save()}
            >
              {editing ? null : <Plus className="h-4 w-4" aria-hidden />}
              {saving ? "Ukládám…" : editing ? "Uložit změny" : "Vytvořit + QR"}
            </Button>
            {editing ? <Button onClick={resetForm}>Zrušit</Button> : null}
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="relative w-[300px] max-w-full">
            <span className="sr-only">Hledat místnost</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[var(--mj-ink-muted)]"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="kód, název…"
              className="pl-8 text-[14px] leading-5"
            />
          </label>
          <label className="flex items-center gap-2 text-[14px] leading-5 font-bold text-[var(--mj-ink)]">
            <input
              type="checkbox"
              checked={onlyWithoutLabel}
              onChange={(e) => setOnlyWithoutLabel(e.target.checked)}
              className={CHECKBOX}
            />
            Jen bez štítku
          </label>
          <span className="flex-1" />
          {canManageRegister ? (
            <Button disabled={visibleSelected.length === 0} onClick={() => setLabelIds(visibleSelected)}>
              <Printer className="h-4 w-4" aria-hidden />
              {`Tisk štítků${visibleSelected.length ? ` · ${visibleSelected.length}` : ""}`}
            </Button>
          ) : null}
        </div>

        <Table dense aria-label="Místnosti">
          <THead>
            <TR>
              {canManageRegister ? (
                <TH className="w-10">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Vybrat vše"
                    className={CHECKBOX}
                  />
                </TH>
              ) : null}
              <TH>Kód</TH>
              <TH className="min-w-[14rem]">Název</TH>
              <TH>Budova</TH>
              <TH numeric>Položek</TH>
              <TH>Štítek</TH>
              <TH className="text-right">Akce</TH>
            </TR>
          </THead>
          <TBody>
            {rooms.length === 0 ? (
              <TR>
                <TD colSpan={canManageRegister ? 7 : 6} className="py-10 text-center text-[var(--mj-ink-muted)]">
                  Zatím žádné místnosti.
                </TD>
              </TR>
            ) : filteredRooms.length === 0 ? (
              <TR>
                <TD colSpan={canManageRegister ? 7 : 6} className="py-10 text-center text-[var(--mj-ink-muted)]">
                  Žádná místnost neodpovídá hledání.
                </TD>
              </TR>
            ) : (
              filteredRooms.map((r) => {
                const active = r.is_active !== false;
                const isSelected = selected.includes(r.id);
                const itemCount = r._count?.equipment_items ?? 0;
                return (
                  <TR
                    key={r.id}
                    aria-selected={isSelected ? true : undefined}
                    data-inactive={active ? undefined : "true"}
                    className="data-[inactive=true]:text-[var(--mj-ink-muted)]"
                  >
                    {canManageRegister ? (
                      <TD>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleOne(r.id)}
                          aria-label={`Vybrat ${r.code}`}
                          className={CHECKBOX}
                        />
                      </TD>
                    ) : null}
                    <TD className="font-mono text-[13px] whitespace-nowrap">{r.code}</TD>
                    <RoomNameCell id={r.id} name={r.name} active={active} />
                    <TD>{r.building ?? "—"}</TD>
                    <TD numeric>{itemCount}</TD>
                    <TD className="whitespace-nowrap">
                      {r.label_printed_at ? <Badge tone="success">vytištěn</Badge> : "—"}
                    </TD>
                    <TD>
                      <RoomRowActions
                        active={active}
                        itemCount={itemCount}
                        onPrintLabel={() => setLabelIds([r.id])}
                        onEdit={() => startEdit(r)}
                        onRemove={() => void remove(r)}
                        onReactivate={() => void reactivate(r)}
                      />
                    </TD>
                  </TR>
                );
              })
            )}
          </TBody>
        </Table>

        <p className="m-0 text-[13px] leading-[18px] tabular-nums text-[var(--mj-ink-muted)]">
          Místností: <strong className="text-[var(--mj-ink)]">{rooms.length}</strong>
          {search.trim() ? (
            <>
              {" "}
              · zobrazeno <strong className="text-[var(--mj-ink)]">{filteredRooms.length}</strong>
            </>
          ) : null}
          {visibleSelected.length > 0 ? (
            <>
              {" "}
              · vybráno <strong className="text-[var(--mj-ink)]">{visibleSelected.length}</strong>
            </>
          ) : null}
        </p>
      </div>
      <LabelPrintDialog
        open={labelIds != null}
        kind="room"
        ids={labelIds ?? []}
        canConfirm={canManageRegister}
        onClose={() => setLabelIds(null)}
        onConfirmed={(confirmedIds, updated) => {
          // Vytištěné místnosti z výběru pryč — jinak by je další tisk přibalil znovu.
          setSelected((prev) => prev.filter((id) => !confirmedIds.includes(id)));
          setError("");
          setOkMsg(`Označeno jako vytištěné: ${labelsCountLabel(updated)}.`);
          void load();
        }}
      />
    </div>
  );
}

/**
 * Buňka Název v seznamu místností: odkaz na detail, u neaktivní místnosti štítek „neaktivní“.
 * Zkracuje se jen název (`truncate`, plný název v `title` buňky); štítek má `shrink-0`, takže zůstane
 * vidět i u dlouhého názvu. `max-w-0` nechá šířku sloupce na ostatních sloupcích (jako `TD truncate`).
 */
export function RoomNameCell({ id, name, active }: { id: number; name: string; active: boolean }) {
  return (
    <TD title={name} className="max-w-0">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href={`/equipment/rooms/${id}`}
          className="min-w-0 truncate font-bold text-[var(--mj-ink)] no-underline hover:underline"
        >
          {name}
        </Link>
        {!active ? (
          <Badge tone="neutral" className="shrink-0">
            neaktivní
          </Badge>
        ) : null}
      </div>
    </TD>
  );
}
