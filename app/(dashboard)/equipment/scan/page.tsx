"use client";

import { useRef, useState } from "react";
import { DoorOpen } from "lucide-react";
import {
  EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM,
  EQUIPMENT_MANUAL_CODE_PLACEHOLDER_WITH_ROOM,
} from "../_components/EquipmentCodeBadge";
import { EquipmentDialog } from "../_components/EquipmentDialog";
import { MovementNotifyCheckbox, useMovementNotifyPreference } from "../_components/MovementNotifyCheckbox";
import { QrCameraReader } from "../_components/QrCameraReader";
import {
  TERRAIN_HINT,
  TERRAIN_INPUT,
  TERRAIN_LABEL,
  TERRAIN_LINK_BLOCK,
  TERRAIN_OUTLINE,
  TERRAIN_PRIMARY,
  TerrainHeader,
  TerrainHeaderLink,
  TerrainStatus,
} from "../_components/TerrainScreen";
import { Button } from "../_components/ui/Button";
import { Input, Label } from "../_components/ui/Field";
import { FieldFetchTimeoutError, fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";

type RoomInfo = { id: number; name: string; code: string };
type LookupResult = {
  type: string;
  id: number;
  name?: string;
  code?: string;
  status?: string;
  asset_tag?: string;
  qr_code?: string;
  /** U položky: místnost, ve které je evidovaná. */
  room?: { id: number; name: string; code: string } | null;
};
type PendingItem = { id: number; name: string; assetTag: string | null };
type Choice = { item: LookupResult; room: LookupResult };
/** Jediné stavové místo nad kamerou — se zapnutou kamerou je vše pod ní mimo obrazovku telefonu. */
type Status = { tone: "error" | "info" | "success"; text: string; protocolUrl?: string } | null;

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}

export default function EquipmentScanClient() {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [manual, setManual] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>(null);
  const [pendingItem, setPendingItem] = useState<PendingItem | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [placing, setPlacing] = useState(false);
  const [notify, setNotify] = useMovementNotifyPreference();
  const roomRef = useRef<RoomInfo | null>(null);
  const busyRef = useRef(false);
  /** Změna vymaže paměť brány kamery (po změně místnosti jde vše naskenovat znovu). */
  const [gateResetKey, setGateResetKey] = useState(0);

  roomRef.current = room;

  const setError = (text: string) => setStatus({ tone: "error", text });
  const setInfo = (text: string) => setStatus({ tone: "info", text });
  const push = (msg: string) => setLog((l) => [msg, ...l].slice(0, 30));

  const placeItem = async (item: PendingItem, target: RoomInfo) => {
    let placeRes: Response;
    try {
      placeRes = await fieldFetch("/api/equipment/placement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equipment_id: item.id, to_room_id: target.id, source: "scan", notify }),
      });
    } catch (e) {
      setError(fieldFetchErrorMessage(e));
      return;
    }
    const placeData = await placeRes.json().catch(() => ({}));
    if (!placeRes.ok) {
      setError(placeData.error ?? "Umístění se nepodařilo.");
      return;
    }
    const text = `Umístěno: ${item.name} → ${target.code}`;
    push(text);
    setStatus({ tone: "success", text, protocolUrl: placeData.protocolUrl || undefined });
    vibrate([40, 40, 40]);
  };

  const confirmPlace = async () => {
    const item = pendingItem;
    const target = roomRef.current;
    if (!item || !target) return;
    setPlacing(true);
    try {
      await placeItem(item, target);
    } finally {
      setPlacing(false);
      setPendingItem(null);
      busyRef.current = false;
    }
  };

  const cancelPlace = () => {
    setPendingItem(null);
    busyRef.current = false;
  };

  /** Zpracuje výsledek lookupu; true = otevřel se dialog a zámek zůstává. */
  const applyResult = (data: LookupResult): boolean => {
    const currentRoom = roomRef.current;

    if (data.type === "room") {
      if (currentRoom?.id === data.id) {
        setInfo(`Místnost ${data.code} – ${data.name} už je vybraná.`);
        return false;
      }
      setRoom({ id: data.id, name: data.name ?? "", code: data.code ?? "" });
      setStatus({ tone: "success", text: `Místnost ${data.code} – ${data.name}. Teď skenujte majetek.` });
      push(`Místnost: ${data.code} – ${data.name}`);
      vibrate(50);
      return false;
    }
    if (data.type === "item") {
      if (!currentRoom) {
        setError("Nejdřív naskenujte QR místnosti.");
        return false;
      }
      const name = data.name ?? `Položka #${data.id}`;
      if (data.room?.id === currentRoom.id) {
        setInfo(`„${name}“ už je v místnosti ${currentRoom.code}.`);
        return false;
      }
      setPendingItem({ id: data.id, name, assetTag: data.asset_tag ?? null });
      vibrate(50);
      return true;
    }
    if (data.type === "qr_pool" && data.status === "available") {
      setError("Tento štítek zatím nepatří žádné položce v evidenci.");
      return false;
    }
    setError("Tento kód tu nejde použít.");
    return false;
  };

  /** Kód z kamery prošel bránou `QrCameraReader`; zpracuje se, jen když obrazovka nic nezpracovává. */
  const handleCode = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    if (busyRef.current) return;
    busyRef.current = true;
    setStatus(null);

    let keepLock = false;
    try {
      let res: Response;
      try {
        res = await fieldFetch(`/api/equipment/lookup?code=${encodeURIComponent(code)}`);
      } catch (e) {
        setError(
          e instanceof FieldFetchTimeoutError
            ? "Server neodpovídá. Oddalte kameru a naskenujte kód znovu."
            : "Spojení se serverem selhalo. Oddalte kameru a naskenujte kód znovu."
        );
        return;
      }
      const data: LookupResult & { error?: string; item?: LookupResult; room?: LookupResult } = await res
        .json()
        .catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Kód nenalezen.");
        return;
      }
      if (data.type === "ambiguous" && data.item && data.room) {
        keepLock = true;
        setChoice({ item: data.item, room: data.room as LookupResult });
        return;
      }
      keepLock = applyResult(data);
    } finally {
      if (!keepLock) busyRef.current = false;
    }
  };

  const pick = (result: LookupResult) => {
    setChoice(null);
    const keepLock = applyResult(result);
    if (!keepLock) busyRef.current = false;
  };

  return (
    // Terénní obrazovka (paleta B): vždy světlá, hlavní akce modrá (--mj-field-action).
    <div data-module-variant="teren" className="mx-auto flex max-w-lg flex-col">
      <TerrainHeader
        backHref="/equipment"
        title="Skenovat a spárovat"
        actions={<TerrainHeaderLink href="/equipment?scope=all&unassigned=1">Nezařazené</TerrainHeaderLink>}
      />

      <div className="flex flex-col gap-3 p-4">
        {room ? (
          <div className="flex items-center gap-3 rounded-[var(--mj-radius-lg)] border-2 border-[color:var(--mj-ink)] bg-[var(--mj-surface-raised)] py-3 pr-3 pl-3.5">
            <DoorOpen size={24} strokeWidth={2} aria-hidden="true" className="shrink-0 text-[var(--mj-ink)]" />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] leading-[18px] font-bold text-[var(--mj-ink-muted)]">Cílová místnost</div>
              <strong className="block text-[18px] leading-6 font-black break-words text-[var(--mj-ink)]">
                {room.code} – {room.name}
              </strong>
            </div>
            <Button
              size="lg"
              className={`h-11 px-3.5 ${TERRAIN_OUTLINE}`}
              onClick={() => {
                setRoom(null);
                setPendingItem(null);
                setStatus(null);
                busyRef.current = false;
                setGateResetKey((k) => k + 1);
              }}
            >
              Změnit
            </Button>
          </div>
        ) : (
          <p className={TERRAIN_HINT}>
            Nejdřív naskenujte QR místnosti, potom QR majetku. Místnost zůstane nastavená, další kusy jdou
            za sebou. Před uložením se zeptáme na potvrzení.
          </p>
        )}

        {status ? (
          <TerrainStatus tone={status.tone}>
            {status.text}
            {status.protocolUrl ? (
              <a href={status.protocolUrl} className={TERRAIN_LINK_BLOCK}>
                Tisk protokolu
              </a>
            ) : null}
          </TerrainStatus>
        ) : null}

        <QrCameraReader
          onCode={(code) => {
            // Zaneprázdněná obrazovka kód nepřevezme — brána si ho nezapamatuje (jako dřív).
            if (busyRef.current) return false;
            void handleCode(code);
          }}
          onError={setError}
          resetKey={gateResetKey}
        />

        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCode(manual);
            setManual("");
          }}
        >
          <Label htmlFor="scan-manual" className={TERRAIN_LABEL}>
            Ruční zadání kódu
          </Label>
          <Input
            id="scan-manual"
            className={`${TERRAIN_INPUT} font-mono`}
            placeholder={EQUIPMENT_MANUAL_CODE_PLACEHOLDER_WITH_ROOM}
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <Button type="submit" variant="primary" size="lg" className={`w-full ${TERRAIN_PRIMARY}`}>
            OK
          </Button>
          <p className={TERRAIN_HINT}>{EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM}</p>
        </form>

        {log.length > 0 ? (
          <ul className="m-0 list-none border-b border-[color:var(--mj-line-strong)] p-0 text-[15px] leading-5 text-[var(--mj-ink)]">
            {log.map((l, i) => (
              <li
                key={`${i}-${l}`}
                className={`border-t py-2.5 ${i === 0 ? "border-[color:var(--mj-ink)]" : "border-[color:var(--mj-line-strong)]"}`}
              >
                {l}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <EquipmentDialog
        open={!!pendingItem && !!room}
        title="Umístit majetek do místnosti?"
        confirmLabel="Ano, umístit"
        busy={placing}
        onConfirm={() => void confirmPlace()}
        onCancel={cancelPlace}
      >
        {pendingItem && room ? (
          <div className="space-y-3">
            <p className="text-[15px] leading-[21px] text-[var(--mj-ink)]">
              Umístit <strong>„{pendingItem.name}“</strong>
              {pendingItem.assetTag ? (
                <>
                  {" "}
                  (inv. <span className="font-mono">{pendingItem.assetTag}</span>)
                </>
              ) : null}{" "}
              do <strong>{room.code} – {room.name}</strong>?
            </p>
            <MovementNotifyCheckbox checked={notify} onChange={setNotify} />
          </div>
        ) : null}
      </EquipmentDialog>

      <EquipmentDialog
        open={!!choice}
        title="Kód odpovídá místnosti i položce"
        onCancel={() => {
          setChoice(null);
          busyRef.current = false;
        }}
      >
        {choice ? (
          <div className="space-y-2">
            <p className="text-[15px] leading-[21px] text-[var(--mj-ink)]">Vyberte, co jste zadali:</p>
            <Button
              size="lg"
              onClick={() => pick(choice.room)}
              className={`h-auto min-h-12 w-full justify-start py-2 text-left font-normal whitespace-normal ${TERRAIN_OUTLINE}`}
            >
              <span>
                Místnost <strong>{choice.room.code}</strong> – {choice.room.name}
              </span>
            </Button>
            <Button
              size="lg"
              onClick={() => pick(choice.item)}
              className={`h-auto min-h-12 w-full justify-start py-2 text-left font-normal whitespace-normal ${TERRAIN_OUTLINE}`}
            >
              <span>
                Položka <strong className="font-mono">{choice.item.asset_tag}</strong> – {choice.item.name}
              </span>
            </Button>
          </div>
        ) : null}
      </EquipmentDialog>
    </div>
  );
}
