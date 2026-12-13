"use client";

import { useState } from "react";
import {
  EQUIPMENT_MANUAL_CODE_HINT,
  EQUIPMENT_MANUAL_CODE_PLACEHOLDER,
} from "../_components/EquipmentCodeBadge";
import { MovementNotifyCheckbox, useMovementNotifyPreference } from "../_components/MovementNotifyCheckbox";
import {
  TERRAIN_HINT,
  TERRAIN_INPUT,
  TERRAIN_LABEL,
  TERRAIN_LINK_BLOCK,
  TERRAIN_OUTLINE,
  TERRAIN_PRIMARY,
  TERRAIN_TEXTAREA,
  TerrainHeader,
  TerrainStatus,
} from "../_components/TerrainScreen";
import { Button } from "../_components/ui/Button";
import { Input, Label, Textarea } from "../_components/ui/Field";
import { Select } from "../_components/ui/Select";
import { FieldFetchTimeoutError, fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";

type Item = { id: number; name: string; asset_tag?: string | null; room?: { id: number } | null };
type Status = { tone: "error" | "success"; text: string; protocolUrl?: string } | null;

export default function PresunPage() {
  const [code, setCode] = useState("");
  const [item, setItem] = useState<Item | null>(null);
  const [rooms, setRooms] = useState<{ id: number; name: string; code: string }[]>([]);
  const [toRoom, setToRoom] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [searching, setSearching] = useState(false);
  const [moving, setMoving] = useState(false);
  const [notify, setNotify] = useMovementNotifyPreference();

  const lookup = async () => {
    if (!code.trim() || searching) return;
    setStatus(null);
    setSearching(true);
    try {
      const res = await fieldFetch(`/api/equipment/lookup?code=${encodeURIComponent(code.trim())}&target=item`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.type !== "item") {
        setStatus({ tone: "error", text: data.error ?? "Položka nenalezena." });
        setItem(null);
        return;
      }
      setItem(data);
      if (rooms.length === 0) {
        const r = await fieldFetch("/api/equipment/rooms");
        const roomList = await r.json().catch(() => []);
        setRooms(Array.isArray(roomList) ? roomList : []);
      }
    } catch (e) {
      setStatus({
        tone: "error",
        text:
          e instanceof FieldFetchTimeoutError
            ? "Server neodpovídá. Zkuste položku vyhledat znovu."
            : "Spojení se serverem selhalo. Zkuste položku vyhledat znovu.",
      });
    } finally {
      setSearching(false);
    }
  };

  const transfer = async () => {
    if (!item || !toRoom || moving) return;
    setStatus(null);
    setMoving(true);
    try {
      const res = await fieldFetch("/api/equipment/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equipment_id: item.id, to_room_id: parseInt(toRoom, 10), notes, notify }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus({ tone: "error", text: data.error ?? "Přesun se nepodařil." });
        return;
      }
      const target = rooms.find((r) => String(r.id) === toRoom);
      setStatus({
        tone: "success",
        text: `Přesunuto: ${item.name}${target ? ` → ${target.code} – ${target.name}` : ""}.`,
        protocolUrl: data.protocolUrl || undefined,
      });
      // Formulář je připravený na další kus (a druhé ťuknutí nic nepošle).
      setItem(null);
      setCode("");
      setToRoom("");
      setNotes("");
    } catch (e) {
      setStatus({ tone: "error", text: fieldFetchErrorMessage(e) });
    } finally {
      setMoving(false);
    }
  };

  return (
    // Terénní obrazovka (paleta B): vždy světlá, hlavní akce modrá (--mj-field-action).
    <div data-module-variant="teren" className="mx-auto flex max-w-lg flex-col">
      <TerrainHeader backHref="/equipment" title="Přesun majetku" />

      <div className="flex flex-col gap-3 p-4">
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void lookup();
          }}
        >
          <Label htmlFor="presun-code" className={TERRAIN_LABEL}>
            Inventární č. / kód
          </Label>
          <Input
            id="presun-code"
            className={`${TERRAIN_INPUT} font-mono`}
            placeholder={EQUIPMENT_MANUAL_CODE_PLACEHOLDER}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          {/* Jediná plná (modrá) akce obrazovky: hledání, dokud není vybraná položka; pak „Přesunout“. */}
          <Button
            type="submit"
            variant={item ? "secondary" : "primary"}
            size="lg"
            disabled={searching}
            aria-busy={searching || undefined}
            className={`w-full ${item ? TERRAIN_OUTLINE : TERRAIN_PRIMARY}`}
          >
            {searching ? "Hledám…" : "Najít"}
          </Button>
          <p className={TERRAIN_HINT}>{EQUIPMENT_MANUAL_CODE_HINT}</p>
        </form>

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

        {item ? (
          <div className="flex flex-col gap-3 rounded-[var(--mj-radius-lg)] border-2 border-[color:var(--mj-ink)] bg-[var(--mj-surface-raised)] p-4"
          >
            <p className="m-0 text-[18px] leading-6 font-black break-words text-[var(--mj-ink)]">
              {item.name}
              {item.asset_tag ? (
                <span className="ml-2 font-mono text-[15px] font-normal text-[var(--mj-ink-muted)]">{item.asset_tag}</span>
              ) : null}
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="presun-room" className={TERRAIN_LABEL}>
                Cílová místnost
              </Label>
              <Select
                id="presun-room"
                size="lg"
                value={toRoom}
                onChange={setToRoom}
                allLabel="— Vyberte místnost —"
                options={rooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="presun-notes" className={TERRAIN_LABEL}>
                Poznámka
              </Label>
              <Textarea
                id="presun-notes"
                className={TERRAIN_TEXTAREA}
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <MovementNotifyCheckbox checked={notify} onChange={setNotify} />
            <Button
              variant="primary"
              size="lg"
              disabled={!toRoom || moving}
              aria-busy={moving || undefined}
              onClick={() => void transfer()}
              className={`w-full ${TERRAIN_PRIMARY}`}
            >
              {moving ? "Přesouvám…" : "Přesunout"}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
