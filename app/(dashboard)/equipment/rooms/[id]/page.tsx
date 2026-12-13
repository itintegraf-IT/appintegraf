"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert } from "../../_components/ui/Alert";
import { ButtonLink } from "../../_components/ui/Button";
import { askSendEquipmentMovementNotify } from "@/lib/equipment/ask-send-notify";
import { readApiResponse } from "@/lib/equipment/api-response";
import { RoomDetailView, type RoomDetail, type RoomMessage, type RoomOption } from "./RoomDetailView";

const NETWORK_ERROR = "Spojení se serverem selhalo. Zkuste stránku načíst znovu.";

export default function RoomDetailClient() {
  const params = useParams();
  const id = params.id as string;
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [toRoom, setToRoom] = useState("");
  const [msg, setMsg] = useState<RoomMessage | null>(null);

  const loadRoom = useCallback(
    () =>
      fetch(`/api/equipment/rooms/${id}`)
        .then((res) => readApiResponse<RoomDetail>(res, "Místnost se nepodařilo načíst."))
        .then((result) => {
          if (!result.ok) {
            setRoom(null);
            setLoadError(result.error);
            return;
          }
          setRoom(result.data);
          setLoadError(null);
        })
        .catch(() => setLoadError(NETWORK_ERROR)),
    [id]
  );

  useEffect(() => {
    void loadRoom();
    fetch("/api/equipment/rooms")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setRooms(Array.isArray(d) ? d : []))
      .catch(() => setRooms([]));
  }, [loadRoom]);

  const toggle = (itemId: number) => {
    setSelected((p) => (p.includes(itemId) ? p.filter((x) => x !== itemId) : [...p, itemId]));
  };

  const bulkMove = async () => {
    setMsg(null);
    const notify = askSendEquipmentMovementNotify();
    let result;
    try {
      const res = await fetch("/api/equipment/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          equipment_ids: selected,
          to_room_id: parseInt(toRoom, 10),
          notify,
        }),
      });
      result = await readApiResponse<{ results?: unknown[] }>(res, "Přesun se nepodařil.");
    } catch {
      setMsg({ tone: "error", text: "Spojení se serverem selhalo. Nic se nepřesunulo — zkuste to znovu." });
      return;
    }
    if (!result.ok) {
      setMsg({ tone: "error", text: result.error });
      return;
    }
    setMsg({ tone: "ok", text: `Přesunuto ${result.data.results?.length ?? 0} položek.` });
    setSelected([]);
    await loadRoom();
  };

  if (loadError) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 py-10">
        <Alert tone="danger">{loadError}</Alert>
        <ButtonLink href="/equipment/rooms" className="w-fit">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Zpět na místnosti
        </ButtonLink>
      </div>
    );
  }

  if (!room) return <p className="m-0 p-4 text-[var(--mj-ink-muted)]">Načítání…</p>;

  return (
    <RoomDetailView
      room={room}
      rooms={rooms}
      selected={selected}
      onToggle={toggle}
      toRoom={toRoom}
      onToRoomChange={setToRoom}
      onMove={() => void bulkMove()}
      msg={msg}
      onLabelChanged={() => void loadRoom()}
    />
  );
}
