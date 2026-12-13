"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { readApiResponse } from "@/lib/equipment/api-response";
import { askSendEquipmentMovementNotify } from "@/lib/equipment/ask-send-notify";
import { fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";
import { MovementNotifyCheckbox, useMovementNotifyPreference } from "./MovementNotifyCheckbox";
import { Button, buttonClasses } from "./ui/Button";
import { Textarea } from "./ui/Field";
import { Select } from "./ui/Select";

type Room = { id: number; name: string; code: string };

/** Výchozí spouštěč: tlačítko sady (secondary); obrazovky si mohou předat vlastní `triggerClassName`. */
const DEFAULT_TRIGGER_CLASS = buttonClasses({ variant: "secondary" });

export function EquipmentTransferModal({
  equipmentId,
  rooms,
  currentRoomId,
  defaultToRoomId = null,
  notifyChoice = "confirm",
  triggerLabel = "Přesunout",
  triggerClassName = DEFAULT_TRIGGER_CLASS,
  triggerDisabled = false,
}: {
  equipmentId: number;
  rooms: Room[];
  currentRoomId: number | null;
  /** Předvybraná cílová místnost (např. místnost zjištěná inventurou). */
  defaultToRoomId?: number | null;
  /**
   * Volba notifikace: `confirm` = dotaz po potvrzení (karta položky), `checkbox` = zaškrtávátko
   * v dialogu (terénní obrazovky — bez `window.confirm`).
   */
  notifyChoice?: "confirm" | "checkbox";
  triggerLabel?: string;
  triggerClassName?: string;
  triggerDisabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [toRoom, setToRoom] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [protocolUrl, setProtocolUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notifyPreference, setNotifyPreference] = useMovementNotifyPreference();
  const router = useRouter();

  const submit = async () => {
    if (busy) return;
    setError("");
    const notify = notifyChoice === "checkbox" ? notifyPreference : askSendEquipmentMovementNotify();
    setBusy(true);
    try {
      let res: Response;
      try {
        res = await fieldFetch("/api/equipment/transfers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            equipment_id: equipmentId,
            to_room_id: parseInt(toRoom, 10),
            notes,
            notify,
          }),
        });
      } catch (e) {
        setError(fieldFetchErrorMessage(e));
        return;
      }
      const result = await readApiResponse<{ protocolUrl?: string }>(res, "Přesun se nepodařilo uložit.");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setProtocolUrl(result.data.protocolUrl ?? "");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const openModal = () => {
    setError("");
    setProtocolUrl("");
    if (defaultToRoomId != null && defaultToRoomId !== currentRoomId) setToRoom(String(defaultToRoomId));
    setOpen(true);
  };

  return (
    <>
      <button type="button" onClick={openModal} disabled={triggerDisabled} className={triggerClassName}>
        {triggerLabel}
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(35,31,32,0.45)] p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Přesun do místnosti"
            className="flex w-full max-w-md flex-col gap-3 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)] shadow-[var(--mj-shadow-pop)]"
          >
            <h3 className="m-0 text-[17px] leading-6 font-bold text-[var(--mj-ink)]">Přesun do místnosti</h3>
            <Select
              aria-label="Cílová místnost"
              value={toRoom}
              onChange={setToRoom}
              allLabel="— Cílová místnost —"
              options={rooms
                .filter((r) => r.id !== currentRoomId)
                .map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
            />
            <Textarea
              aria-label="Poznámka"
              rows={2}
              placeholder="Poznámka"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            {notifyChoice === "checkbox" ? (
              <MovementNotifyCheckbox checked={notifyPreference} onChange={setNotifyPreference} />
            ) : null}
            {error ? (
              <p role="alert" className="m-0 flex items-start gap-2 text-[14px] leading-5 font-bold text-[var(--mj-danger)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {error}
              </p>
            ) : null}
            {protocolUrl ? (
              <p role="status" className="m-0 space-y-1 text-[14px] leading-5">
                <span className="block">Přesun je uložený.</span>
                <a
                  href={protocolUrl}
                  className="inline-flex min-h-11 items-center font-bold text-[var(--mj-ink)] underline underline-offset-2 hover:text-[var(--mj-ink-muted)]"
                >
                  Tisk protokolu
                </a>
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {!protocolUrl ? (
                <Button
                  variant="primary"
                  disabled={!toRoom || busy}
                  aria-busy={busy || undefined}
                  onClick={() => void submit()}
                  className="h-11"
                >
                  {busy ? "Ukládám…" : "Potvrdit"}
                </Button>
              ) : null}
              <Button onClick={() => setOpen(false)} className="h-11">
                Zavřít
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
