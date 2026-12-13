"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRightLeft } from "lucide-react";
import { EquipmentCodeBadge } from "../../_components/EquipmentCodeBadge";
import { LabelPrintButton } from "../../_components/LabelPrintButton";
import { Button } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { KeyValue, type KeyValueRow } from "../../_components/ui/KeyValue";
import { Select } from "../../_components/ui/Select";
import { Table, TBody, TD, TH, THead, TR } from "../../_components/ui/Table";

export type RoomItem = {
  id: number;
  name: string;
  asset_tag: string | null;
  equipment_categories: { name: string };
};

export type RoomDetail = {
  id: number;
  name: string;
  code: string;
  qr_code: string;
  building: string | null;
  floor: string | null;
  label_printed_at: string | null;
  can_manage_register: boolean;
  items: RoomItem[];
};

export type RoomOption = { id: number; name: string; code: string };

export type RoomMessage = { tone: "ok" | "error"; text: string };

type Props = {
  room: RoomDetail;
  /** Aktivní místnosti pro výběr cíle přesunu (aktuální místnost se z nabídky vynechá). */
  rooms: RoomOption[];
  selected: number[];
  onToggle: (itemId: number) => void;
  toRoom: string;
  onToRoomChange: (value: string) => void;
  onMove: () => void;
  msg: RoomMessage | null;
  /** Po změně stavu štítku znovu načíst místnost. */
  onLabelChanged: () => void;
};

/** Zaškrtávátko výběru řádku (jako v přehledu evidence): barva textu, ne červená. */
const CHECKBOX = "h-4 w-4 cursor-pointer accent-[var(--mj-ink)]";

/**
 * Detail místnosti v novém vzhledu (sourozenec detailu položky, artboard Detail): hlavička se zpětným
 * odkazem, nadpisem „kód – název“ a tiskem štítku; vlevo majetek v místnosti s hromadným přesunem,
 * vpravo kód / QR místnosti a údaje (`KeyValue`). Data, akce a texty jsou stejné jako před redesignem;
 * stav a načítání drží `page.tsx`.
 */
export function RoomDetailView({
  room,
  rooms,
  selected,
  onToggle,
  toRoom,
  onToRoomChange,
  onMove,
  msg,
  onLabelChanged,
}: Props) {
  const place = [room.building, room.floor].filter(Boolean).join(", ");
  const items = room.items ?? [];

  const infoRows: KeyValueRow[] = [
    { label: "Kód místnosti", value: <span className="font-mono">{room.code}</span> },
    { label: "Budova", value: room.building ?? "—" },
    { label: "Patro", value: room.floor ?? "—" },
    { label: "Položek", value: items.length },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Link
            href="/equipment/rooms"
            className="inline-flex w-fit items-center gap-1 text-[13px] leading-[18px] text-[var(--mj-ink-muted)] no-underline hover:text-[var(--mj-ink)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Zpět
          </Link>
          <p className="m-0 text-[12px] leading-4 font-bold tracking-[0.08em] uppercase text-[var(--mj-ink-muted)]">
            Místnost
          </p>
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)] [overflow-wrap:anywhere]">
            {room.code} – {room.name}
          </h1>
          {place ? <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">{place}</p> : null}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <LabelPrintButton
            kind="room"
            id={room.id}
            printedAt={room.label_printed_at}
            canConfirm={room.can_manage_register}
            onChanged={onLabelChanged}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <Card title="Majetek v místnosti">
            <div className="flex flex-col gap-3">
              {selected.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] px-3 py-2">
                  <span className="text-[14px] leading-5 font-bold tabular-nums">Vybráno: {selected.length}</span>
                  <span className="flex-1" />
                  <div className="w-56">
                    <Select
                      aria-label="Cílová místnost"
                      value={toRoom}
                      onChange={onToRoomChange}
                      allLabel="Cílová místnost"
                      options={rooms
                        .filter((r) => r.id !== room.id)
                        .map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
                    />
                  </div>
                  <Button variant="primary" disabled={!toRoom} onClick={onMove}>
                    <ArrowRightLeft className="h-4 w-4" aria-hidden />
                    Přesunout vybrané
                  </Button>
                </div>
              ) : null}
              {msg ? (
                <p
                  role={msg.tone === "error" ? "alert" : "status"}
                  className={`m-0 text-[14px] leading-5 font-bold ${
                    msg.tone === "error" ? "text-[var(--mj-danger)]" : "text-[var(--mj-success)]"
                  }`}
                >
                  {msg.text}
                </p>
              ) : null}

              <Table dense aria-label="Majetek v místnosti" wrapClassName="rounded-none border-0 bg-transparent">
                <THead>
                  <TR>
                    <TH className="w-10">
                      <span className="sr-only">Vybrat</span>
                    </TH>
                    <TH className="min-w-[14rem]">Název</TH>
                    <TH>Inv. č.</TH>
                    <TH>Skupina</TH>
                  </TR>
                </THead>
                <TBody>
                  {items.map((it) => {
                    const isSelected = selected.includes(it.id);
                    return (
                      <TR key={it.id} aria-selected={isSelected ? true : undefined}>
                        <TD>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggle(it.id)}
                            aria-label={`Vybrat ${it.name}`}
                            className={CHECKBOX}
                          />
                        </TD>
                        <TD truncate title={it.name}>
                          <Link
                            href={`/equipment/${it.id}`}
                            className="font-bold text-[var(--mj-ink)] no-underline hover:underline"
                          >
                            {it.name}
                          </Link>
                        </TD>
                        <TD className="font-mono text-[13px] whitespace-nowrap">{it.asset_tag ?? "—"}</TD>
                        <TD>{it.equipment_categories?.name}</TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
          </Card>
        </div>

        <aside className="flex min-w-0 flex-[1_1_340px] flex-col gap-6 lg:max-w-[380px]">
          <EquipmentCodeBadge
            primaryLabel="Kód místnosti"
            primaryCode={room.code}
            secondaryCode={room.qr_code !== room.code ? room.qr_code : null}
            qrSrc={`/api/equipment/qr?code=${encodeURIComponent(room.qr_code)}&type=rm`}
            hint="Tento kód zadejte ručně při skenování, pokud nelze naskenovat QR."
          />
          <Card title="Údaje">
            <KeyValue rows={infoRows} />
          </Card>
        </aside>
      </div>
    </div>
  );
}
