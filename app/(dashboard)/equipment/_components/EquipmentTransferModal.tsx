"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { readApiResponse } from "@/lib/equipment/api-response";
import { askSendEquipmentMovementNotify } from "@/lib/equipment/ask-send-notify";
import { fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";
import { MovementNotifyCheckbox, useMovementNotifyPreference } from "./MovementNotifyCheckbox";

type Room = { id: number; name: string; code: string };

const DEFAULT_TRIGGER_CLASS = "rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50";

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Přesun do místnosti"
            className="w-full max-w-md space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-lg"
          >
            <h3 className="font-semibold">Přesun do místnosti</h3>
            <select
              aria-label="Cílová místnost"
              className="min-h-11 w-full rounded-lg border border-border bg-background px-3"
              value={toRoom}
              onChange={(e) => setToRoom(e.target.value)}
            >
              <option value="">— Cílová místnost —</option>
              {rooms
                .filter((r) => r.id !== currentRoomId)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} – {r.name}
                  </option>
                ))}
            </select>
            <textarea
              aria-label="Poznámka"
              className="w-full rounded-lg border border-border bg-background px-3 py-2"
              rows={2}
              placeholder="Poznámka"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            {notifyChoice === "checkbox" ? (
              <MovementNotifyCheckbox checked={notifyPreference} onChange={setNotifyPreference} />
            ) : null}
            {error ? (
              <p role="alert" className="flex items-start gap-2 text-sm font-medium text-primary dark:text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {error}
              </p>
            ) : null}
            {protocolUrl ? (
              <p role="status" className="space-y-1 text-sm">
                <span className="block">Přesun je uložený.</span>
                <a href={protocolUrl} className="inline-flex min-h-11 items-center font-medium text-primary underline">
                  Tisk protokolu
                </a>
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {!protocolUrl ? (
                <button
                  type="button"
                  disabled={!toRoom || busy}
                  onClick={() => void submit()}
                  className="min-h-11 rounded-lg bg-primary px-4 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? "Ukládám…" : "Potvrdit"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-11 rounded-lg border border-border px-4 font-medium hover:bg-muted"
              >
                Zavřít
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
