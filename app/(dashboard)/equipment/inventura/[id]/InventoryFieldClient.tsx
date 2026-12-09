"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Camera, CameraOff, CheckCheck, DoorOpen, Search, Send } from "lucide-react";
import { EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM } from "../../_components/EquipmentCodeBadge";
import { QrCameraReader } from "../../_components/QrCameraReader";
import {
  fieldCounters,
  groupLinesByRoom,
  isDifference,
  needsCount,
  needsExplanation,
  scanFeedback,
  type FieldViewLine,
  type ScanResponse,
} from "@/lib/equipment/inventory-field-view";
import { FIELD_ERROR_CODES } from "@/lib/equipment/inventory-field";
import type { FieldLine } from "@/lib/equipment/inventory-field-actions";
import { itemsCountLabel } from "@/lib/equipment/inventory-status";
import { DifferencesPanel } from "./DifferencesPanel";
import { DocumentPanel } from "./DocumentPanel";
import {
  CountDialog,
  ExplainDialog,
  ManualFindDialog,
  RoomSummaryDialog,
  SubmitDialog,
  type RoomSummary,
} from "./FieldDialogs";
import { FieldLineRow, LineRooms, StatusMessage, primaryButton, secondaryButton, type FieldMessage } from "./FieldUi";
import { RoomsPanel } from "./RoomsPanel";
import { postInventoryAction, vibrate, type InventoryActionResult } from "./field-api";

type Room = { id: number; name: string; code: string };

/** Řádek, jak ho vrací terénní API (`toFieldLine`); import jen typu — serverový kód se do klienta nedostane. */
type ApiLine = FieldLine;

type ScanResult = ScanResponse & { decision: string; line?: ApiLine; requiresCount?: boolean };
type RoomOpenResult = { session: { id: number; roomId: number; roomName: string }; expected: ApiLine[]; message?: string };
type RoomCloseResult = { summary: { found: number; missing: ApiLine[] } };

type Status = (FieldMessage & { assignLineId?: number }) | null;

export type FieldInventoryInfo = {
  id: number;
  categoryName: string;
  campaignName: string | null;
  status: string;
  method: "scan" | "document";
  returnedNote: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
};

const VIBRATE: Record<FieldMessage["tone"], number | number[]> = {
  success: 50,
  warning: [60, 60, 60],
  info: 30,
  error: [200],
};

/** Řádek z odpovědi API, který v seznamu ještě není (sken položky navíc). */
function fromApiLine(l: ApiLine, extra: Partial<FieldViewLine> = {}): FieldViewLine {
  return {
    id: l.id,
    itemId: l.itemId,
    name: l.name,
    assetTag: l.assetTag,
    photoUrl: l.photoUrl,
    status: l.status,
    foundMethod: null,
    expectedRoomId: null,
    expectedRoomName: l.expectedRoomName,
    foundRoomId: null,
    foundRoomName: l.foundRoomName,
    itemRoomId: null,
    expectedQty: l.expectedQty,
    countedQty: l.countedQty,
    isCounted: l.isCounted,
    explanation: null,
    proposedAction: null,
    note: null,
    ...extra,
  };
}

const dateFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Europe/Prague" });

function formatDate(iso: string | null): string {
  return iso ? ` (${dateFormat.format(new Date(iso))})` : "";
}

/** Stav inventury, která už neprobíhá — obrazovka je jen pro čtení. */
function statusBanner(inventory: FieldInventoryInfo): FieldMessage | null {
  if (inventory.status === "in_progress") return null;
  if (inventory.status === "submitted") {
    return {
      tone: "info",
      text: `Inventura je odevzdaná${formatDate(inventory.submittedAt)} a čeká na schválení. Skenovat ani nic měnit už nejde.`,
    };
  }
  if (inventory.status === "approved") {
    return { tone: "success", text: `Inventura je schválená${formatDate(inventory.approvedAt)} a uzamčená.` };
  }
  return { tone: "info", text: "Inventura neprobíhá — jen pro čtení." };
}

/**
 * Terénní obrazovka inventury skupiny (mobil): sken místnosti → očekávané položky s fotkou → sken
 * položek → Hotovo v místnosti; rozdíly s vysvětlením; odevzdání. Čtení dat dělá server (page.tsx),
 * změny jdou přes API a `router.refresh()`; mezitím se seznam upraví podle odpovědi.
 */
export function InventoryFieldClient({
  inventory,
  lines: serverLines,
  openRoom: serverOpenRoom,
  rooms,
}: {
  inventory: FieldInventoryInfo;
  lines: FieldViewLine[];
  openRoom: Room | null;
  rooms: Room[];
}) {
  const router = useRouter();
  const readOnly = inventory.status !== "in_progress";
  const isDocument = inventory.method === "document";

  // Místní kopie dat pro okamžitou odezvu; každé nové načtení ze serveru ji nahradí.
  const [syncedLines, setSyncedLines] = useState(serverLines);
  const [lines, setLines] = useState(serverLines);
  if (serverLines !== syncedLines) {
    setSyncedLines(serverLines);
    setLines(serverLines);
  }
  const [syncedRoom, setSyncedRoom] = useState(serverOpenRoom);
  const [openRoom, setOpenRoom] = useState(serverOpenRoom);
  if (serverOpenRoom !== syncedRoom) {
    setSyncedRoom(serverOpenRoom);
    setOpenRoom(serverOpenRoom);
  }

  const [tab, setTab] = useState<"rooms" | "differences">("rooms");
  const [cameraOn, setCameraOn] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [manual, setManual] = useState("");
  const [scanBusy, setScanBusy] = useState(false);

  const [countLine, setCountLine] = useState<FieldViewLine | null>(null);
  const [countBusy, setCountBusy] = useState(false);
  const [countError, setCountError] = useState("");

  const [manualOpen, setManualOpen] = useState(false);
  const [manualBusyId, setManualBusyId] = useState<number | null>(null);
  const [manualError, setManualError] = useState("");

  const [roomSummary, setRoomSummary] = useState<RoomSummary | null>(null);
  const [assignBusyId, setAssignBusyId] = useState<number | null>(null);

  const [explainLine, setExplainLine] = useState<FieldViewLine | null>(null);
  const [explainBusy, setExplainBusy] = useState(false);
  const [explainError, setExplainError] = useState("");

  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitBlockers, setSubmitBlockers] = useState<string[]>([]);

  /** Jeden sken / akce místnosti najednou; kamera mezitím kód nepřevezme. */
  const busyRef = useRef(false);
  const scanAreaRef = useRef<HTMLDivElement>(null);
  /** Zobrazená otevřená místnost — sken a „Hotovo“ míří na ni, ne na dříve kliknutou. */
  const openRoomRef = useRef<Room | null>(openRoom);
  openRoomRef.current = openRoom;

  const counters = fieldCounters(lines);
  const groups = groupLinesByRoom(lines);
  const differences = lines.filter(isDifference).length;
  const unexplained = lines.filter(needsExplanation).length;
  const uncounted = lines.filter(needsCount).length;
  const roomLines = openRoom ? lines.filter((l) => l.expectedRoomId === openRoom.id && l.status !== "extra") : [];
  const roomRemaining = roomLines.filter((l) => l.status === "missing").length;
  const foundHereFromElsewhere = openRoom
    ? lines.filter((l) => l.foundRoomId === openRoom.id && (l.expectedRoomId !== openRoom.id || l.status === "extra"))
    : [];
  const dialogOpen =
    countLine != null || manualOpen || roomSummary != null || explainLine != null || submitOpen;

  const show = (message: NonNullable<Status>) => {
    setStatus(message);
    vibrate(VIBRATE[message.tone]);
  };

  /** Chyba akce: hláška, a když se změnil stav inventury (409), načíst aktuální data. */
  const showFailure = (res: Extract<InventoryActionResult<unknown>, { ok: false }>) => {
    show({ tone: "error", text: res.error });
    if (res.status === 409) router.refresh();
  };

  /** Promítne řádek z odpovědi do místního seznamu a vrátí sloučený řádek. */
  const applyApiLine = (l: ApiLine, patch: Partial<FieldViewLine> = {}): FieldViewLine => {
    const existing = lines.find((x) => x.id === l.id);
    const merged: FieldViewLine = existing
      ? {
          ...existing,
          status: l.status,
          foundRoomName: l.foundRoomName,
          expectedQty: l.expectedQty,
          countedQty: l.countedQty,
          isCounted: l.isCounted,
          ...patch,
        }
      : fromApiLine(l, patch);
    setLines((prev) =>
      prev.some((x) => x.id === l.id) ? prev.map((x) => (x.id === l.id ? merged : x)) : [...prev, merged]
    );
    return merged;
  };

  /**
   * Zobrazená otevřená místnost do požadavku (R16): server akci odmítne (409 `room_changed`), když
   * mezitím jiné zařízení otevřelo jinou místnost — sken ani nález se pak nezapíše jinam, než uživatel vidí.
   */
  const roomBody = (): { roomId?: number } => {
    const room = openRoomRef.current;
    return room ? { roomId: room.id } : {};
  };

  const openCount = (line: FieldViewLine) => {
    setCountError("");
    setCountLine(line);
  };

  const closeRoom = async () => {
    const room = openRoomRef.current;
    if (!room || busyRef.current) return;
    busyRef.current = true;
    setScanBusy(true);
    try {
      const res = await postInventoryAction<RoomCloseResult>(inventory.id, "field", { action: "room_close", roomId: room.id });
      if (!res.ok) {
        showFailure(res);
        return;
      }
      setOpenRoom(null);
      openRoomRef.current = null;
      setRoomSummary({ roomName: room.name, found: res.data.summary.found, missing: res.data.summary.missing });
      show({ tone: "success", text: `Místnost ${room.name} je hotová.` });
      router.refresh();
    } finally {
      busyRef.current = false;
      setScanBusy(false);
    }
  };

  /** Sken kódu místnosti: otevře ji; opětovný sken otevřené místnosti ji uzavře (souhrn). */
  const openRoomByCode = async (code: string, current: Room | null) => {
    const res = await postInventoryAction<RoomOpenResult>(inventory.id, "field", { action: "room_open", code });
    if (!res.ok) {
      showFailure(res);
      return false;
    }
    const { session, expected, message } = res.data;
    if (current && session.roomId === current.id) return true; // volající místnost uzavře
    const room = rooms.find((r) => r.id === session.roomId) ?? { id: session.roomId, name: session.roomName, code: "" };
    setOpenRoom(room);
    openRoomRef.current = room;
    show(
      message
        ? { tone: "info", text: `${room.name}: ${message}. Skenovat můžete dál.` }
        : {
            tone: "success",
            text: `Místnost ${room.name} otevřená — má tu být ${itemsCountLabel(expected.length)}. Skenujte položky.`,
          }
    );
    router.refresh();
    return false;
  };

  const handleCode = async (raw: string) => {
    const code = raw.trim();
    if (!code || readOnly || busyRef.current) return;
    busyRef.current = true;
    setScanBusy(true);
    let closeAfter = false;
    try {
      closeAfter = await processCode(code);
    } finally {
      busyRef.current = false;
      setScanBusy(false);
    }
    // Opětovný sken otevřené místnosti = Hotovo v místnosti (až po uvolnění zámku skenu).
    if (closeAfter) await closeRoom();
  };

  /** Zpracuje kód (místnost / položka). Vrací true, když se má otevřená místnost uzavřít. */
  const processCode = async (code: string): Promise<boolean> => {
    const room = openRoomRef.current;
    if (!room) {
      await openRoomByCode(code, null);
      return false;
    }
    const res = await postInventoryAction<ScanResult>(inventory.id, "field", { action: "scan", code, roomId: room.id });
    if (!res.ok) {
      if (res.code === FIELD_ERROR_CODES.roomQr) {
        return openRoomByCode(code, room);
      }
      showFailure(res);
      return false;
    }
    const data = res.data;
    const feedback = scanFeedback(data);
    let line: FieldViewLine | null = null;
    if (data.line && data.decision !== "already" && data.decision !== "other_category") {
      line = applyApiLine(data.line, { foundRoomId: room.id, foundMethod: "scan" });
    } else if (data.line) {
      line = lines.find((x) => x.id === data.line!.id) ?? fromApiLine(data.line);
    }
    show({ ...feedback, ...(data.decision === "found_no_room" && data.line ? { assignLineId: data.line.id } : {}) });
    if (data.requiresCount && line) openCount({ ...line, isCounted: true });
    router.refresh();
    return false;
  };

  const saveCount = async (value: string) => {
    const line = countLine;
    if (!line || countBusy) return;
    setCountBusy(true);
    setCountError("");
    try {
      const res = await postInventoryAction<{ line: ApiLine }>(inventory.id, "field", {
        action: "count",
        lineId: line.id,
        countedQty: value.trim(),
        ...roomBody(),
      });
      if (!res.ok) {
        if (res.code === FIELD_ERROR_CODES.roomChanged) {
          setCountLine(null);
          showFailure(res);
          return;
        }
        setCountError(res.error);
        if (res.status === 409) router.refresh();
        return;
      }
      const updated = res.data.line;
      const wasMissing = line.status === "missing";
      applyApiLine(
        updated,
        updated.status === "missing"
          ? { foundRoomId: null, foundRoomName: null, foundMethod: null }
          : wasMissing
            ? { foundRoomId: openRoomRef.current?.id ?? null, foundMethod: "manual" }
            : {}
      );
      setCountLine(null);
      show(
        updated.status === "missing"
          ? { tone: "warning", text: `${updated.name}: počet 0 — vedeno jako Chybí.` }
          : { tone: "success", text: `${updated.name}: zjištěno ${updated.countedQty} ks.` }
      );
      router.refresh();
    } finally {
      setCountBusy(false);
    }
  };

  const manualFound = async (line: FieldViewLine) => {
    if (manualBusyId != null) return;
    if (line.isCounted) {
      // Počet > 0 u chybějícího řádku = ruční nález (v otevřené místnosti).
      setManualOpen(false);
      openCount(line);
      return;
    }
    setManualBusyId(line.id);
    setManualError("");
    try {
      const res = await postInventoryAction<{ line: ApiLine }>(inventory.id, "field", {
        action: "manual_found",
        lineId: line.id,
        ...roomBody(),
      });
      if (!res.ok) {
        if (res.code === FIELD_ERROR_CODES.roomChanged) {
          setManualOpen(false);
          showFailure(res);
          return;
        }
        setManualError(res.error);
        if (res.status === 409) router.refresh();
        if (!manualOpen) show({ tone: "error", text: res.error });
        return;
      }
      const updated = res.data.line;
      applyApiLine(updated, { foundRoomId: openRoomRef.current?.id ?? null, foundMethod: "manual" });
      setManualOpen(false);
      show(
        updated.status === "unexpected"
          ? {
              tone: "warning",
              text: `Nalezeno ručně (jinde): ${updated.name} — v evidenci je v místnosti ${updated.expectedRoomName ?? "jiné"}.`,
            }
          : { tone: "success", text: `Nalezeno ručně: ${updated.name}` }
      );
      router.refresh();
    } finally {
      setManualBusyId(null);
    }
  };

  const assignRoom = async (lineId: number) => {
    if (assignBusyId != null) return;
    setAssignBusyId(lineId);
    try {
      const res = await postInventoryAction<{ line: ApiLine }>(inventory.id, "field", { action: "assign_room", lineId });
      if (!res.ok) {
        showFailure(res);
        return;
      }
      const updated = res.data.line;
      const current = lines.find((l) => l.id === lineId);
      applyApiLine(updated, { itemRoomId: current?.foundRoomId ?? null });
      show({ tone: "success", text: `Místnost zapsána: ${updated.name} → ${updated.foundRoomName ?? "zjištěná místnost"}.` });
      router.refresh();
    } finally {
      setAssignBusyId(null);
    }
  };

  const saveExplanation = async (explanation: string, proposedAction: "dispose" | "move" | null) => {
    const line = explainLine;
    if (!line || explainBusy) return;
    setExplainBusy(true);
    setExplainError("");
    try {
      const res = await postInventoryAction<{ line: { id: number; explanation: string; proposedAction: string | null } }>(
        inventory.id,
        "review",
        { action: "explain", lineId: line.id, explanation, proposedAction }
      );
      if (!res.ok) {
        setExplainError(res.error);
        if (res.status === 409) router.refresh();
        return;
      }
      const saved = res.data.line;
      setLines((prev) =>
        prev.map((l) =>
          l.id === saved.id ? { ...l, explanation: saved.explanation, proposedAction: saved.proposedAction } : l
        )
      );
      setExplainLine(null);
      show({ tone: "success", text: `Vysvětlení uloženo: ${line.name}` });
      router.refresh();
    } finally {
      setExplainBusy(false);
    }
  };

  const submit = async () => {
    if (submitBusy) return;
    setSubmitBusy(true);
    setSubmitError("");
    setSubmitBlockers([]);
    try {
      const res = await postInventoryAction<{ status: string }>(inventory.id, "review", { action: "submit" });
      if (!res.ok) {
        if (res.blockers && res.blockers.length > 0) setSubmitBlockers(res.blockers);
        else setSubmitError(res.error);
        if (res.status === 409) router.refresh();
        return;
      }
      setSubmitOpen(false);
      setCameraOn(false);
      show({ tone: "success", text: "Inventura je odevzdaná ke schválení." });
      router.refresh();
    } finally {
      setSubmitBusy(false);
    }
  };

  const verifyDocuments = async (lineIds: number[], note: string) => {
    const res = await postInventoryAction<{ lines: ApiLine[]; skippedLineIds?: number[] }>(inventory.id, "field", {
      action: "document_verify",
      lineIds,
      note,
    });
    if (!res.ok) {
      if (res.status === 409) router.refresh();
      return { error: res.error, field: res.field };
    }
    const updated = new Map(res.data.lines.map((l) => [l.id, l]));
    setLines((prev) =>
      prev.map((l) => {
        const u = updated.get(l.id);
        return u ? { ...l, status: u.status, foundMethod: "document", note } : l;
      })
    );
    const skipped = res.data.skippedLineIds?.length ?? 0;
    show(
      skipped > 0
        ? {
            tone: "warning",
            text: `Ověřeno dokladem: ${itemsCountLabel(res.data.lines.length)}. Přeskočeno ${skipped} — už zjištěné jinak.`,
          }
        : { tone: "success", text: `Ověřeno dokladem: ${itemsCountLabel(res.data.lines.length)}.` }
    );
    router.refresh();
    return null;
  };

  const banner = statusBanner(inventory);
  const lineActions = (line: FieldViewLine) => {
    if (readOnly) return null;
    if (line.status === "missing") {
      return (
        <button
          type="button"
          className={secondaryButton}
          disabled={manualBusyId != null}
          onClick={() => void manualFound(line)}
        >
          {manualBusyId === line.id ? "Ukládám…" : line.isCounted ? "Zadat počet" : "Nalezeno ručně"}
        </button>
      );
    }
    if (line.isCounted) {
      return (
        <button type="button" className={secondaryButton} onClick={() => openCount(line)}>
          {line.countedQty == null ? "Zadat počet" : "Změnit počet"}
        </button>
      );
    }
    return null;
  };

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="space-y-1">
        <Link
          href="/equipment/inventura"
          className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Inventury
        </Link>
        <h1 className="text-xl font-bold break-words">Inventura: {inventory.categoryName}</h1>
        {inventory.campaignName ? <p className="text-sm text-muted-foreground">{inventory.campaignName}</p> : null}
        <p className="text-base">
          Nalezeno{" "}
          <strong>
            {counters.found} / {counters.expected}
          </strong>{" "}
          · zbývá {counters.remaining}
          {!isDocument && counters.roomsTotal > 0 ? ` · místností ${counters.roomsDone}/${counters.roomsTotal}` : ""}
          {counters.extra > 0 ? ` · navíc ${counters.extra}` : ""}
        </p>
      </div>

      {banner ? <StatusMessage message={banner} /> : null}
      {!readOnly && inventory.returnedNote ? (
        <StatusMessage message={{ tone: "warning", text: `Vráceno k doplnění: ${inventory.returnedNote}` }} />
      ) : null}

      <div ref={scanAreaRef} role="tablist" aria-label="Části inventury" className="grid scroll-mt-2 grid-cols-2 gap-2">
        {(
          [
            ["rooms", isDocument ? "Položky" : "Místnosti"],
            ["differences", `Rozdíly (${differences})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 font-medium aria-selected:border-primary aria-selected:bg-secondary aria-selected:text-secondary-foreground"
          >
            {label}
            {key === "differences" && unexplained + uncounted > 0 && !readOnly ? (
              <AlertCircle
                className="h-4 w-4 text-primary dark:text-destructive"
                aria-label={uncounted > 0 ? "chybí vysvětlení nebo počet" : "chybí vysvětlení"}
              />
            ) : null}
          </button>
        ))}
      </div>

      {/* Stav nad kamerou — se zapnutou kamerou je vše pod ní na telefonu mimo obrazovku. */}
      {status ? (
        <StatusMessage message={status}>
          {status.assignLineId != null && !readOnly ? (
            <button
              type="button"
              className={secondaryButton}
              disabled={assignBusyId != null}
              onClick={() => void assignRoom(status.assignLineId!)}
            >
              {assignBusyId === status.assignLineId ? "Zapisuji…" : "Zapsat místnost"}
            </button>
          ) : null}
        </StatusMessage>
      ) : null}

      {tab === "rooms" ? (
        isDocument ? (
          <DocumentPanel lines={lines} readOnly={readOnly} onVerify={verifyDocuments} />
        ) : (
          <div className="space-y-4">
            {!readOnly ? (
              <>
                {openRoom ? (
                  <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-card p-3">
                    <DoorOpen className="h-6 w-6 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-muted-foreground">Otevřená místnost</p>
                      <p className="font-semibold break-words">
                        {openRoom.name}
                        {openRoom.code ? <span className="font-normal text-muted-foreground"> ({openRoom.code})</span> : null}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {roomLines.length === 0 ? "Z vaší skupiny tu nic být nemá" : `Zbývá ${roomRemaining} z ${roomLines.length}`}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
                    Naskenujte QR kód místnosti — uvidíte, co tu z vaší skupiny má být. Opětovný sken místnosti ji
                    uzavře.
                  </p>
                )}

                {cameraOn ? (
                  <QrCameraReader
                    onCode={(code) => {
                      if (busyRef.current) return false;
                      void handleCode(code);
                    }}
                    paused={dialogOpen}
                    onError={(text) => show({ tone: "error", text })}
                  />
                ) : null}

                <form
                  className="space-y-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (busyRef.current) return;
                    void handleCode(manual);
                    setManual("");
                  }}
                >
                  <label htmlFor="inv-manual" className="block text-sm font-medium">
                    Ruční zadání kódu
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="inv-manual"
                      className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 font-mono"
                      value={manual}
                      onChange={(e) => setManual(e.target.value)}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                    />
                    <button type="submit" disabled={scanBusy} className={primaryButton}>
                      {scanBusy ? "…" : "OK"}
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">{EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM}</p>
                </form>
                <button
                  type="button"
                  className={`${secondaryButton} w-full`}
                  onClick={() => {
                    setManualError("");
                    setManualOpen(true);
                  }}
                >
                  <Search className="h-4 w-4" aria-hidden />
                  Najít ručně (položka bez štítku)
                </button>
              </>
            ) : null}

            {openRoom && !readOnly ? (
              <section aria-labelledby="inv-room-heading" className="space-y-2">
                <h2 id="inv-room-heading" className="text-lg font-semibold">
                  Má tu být ({roomLines.length})
                </h2>
                {roomLines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Z vaší skupiny tu nic být nemá.</p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                    {roomLines.map((line) => (
                      <FieldLineRow
                        key={line.id}
                        line={line}
                        detail={<LineRooms line={line} />}
                        actions={lineActions(line)}
                      />
                    ))}
                  </ul>
                )}
                {foundHereFromElsewhere.length > 0 ? (
                  <>
                    <h3 className="pt-2 font-semibold">Nalezeno tu navíc ({foundHereFromElsewhere.length})</h3>
                    <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                      {foundHereFromElsewhere.map((line) => (
                        <FieldLineRow
                          key={line.id}
                          line={line}
                          detail={<LineRooms line={line} />}
                          actions={lineActions(line)}
                        />
                      ))}
                    </ul>
                  </>
                ) : null}
              </section>
            ) : null}

            <section aria-labelledby="inv-rooms-heading" className="space-y-2">
              <h2 id="inv-rooms-heading" className="text-lg font-semibold">
                Místnosti skupiny
              </h2>
              <RoomsPanel groups={groups} openRoomId={openRoom?.id ?? null} />
            </section>
          </div>
        )
      ) : (
        <DifferencesPanel
          lines={lines}
          rooms={rooms}
          readOnly={readOnly}
          busyLineId={assignBusyId}
          onExplain={(line) => {
            setExplainError("");
            setExplainLine(line);
          }}
          onAssignRoom={(line) => void assignRoom(line.id)}
          onCount={openCount}
        />
      )}

      {!readOnly ? (
        <div className="sticky bottom-0 z-10 -mx-2 flex gap-2 border-t border-border bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {!isDocument && openRoom && tab === "rooms" ? (
            <button
              type="button"
              className={`${secondaryButton} flex-1`}
              disabled={scanBusy}
              onClick={() => void closeRoom()}
            >
              <CheckCheck className="h-5 w-5" aria-hidden />
              Hotovo v místnosti
            </button>
          ) : (
            <button
              type="button"
              className={`${isDocument ? primaryButton : secondaryButton} flex-1`}
              onClick={() => {
                setSubmitError("");
                setSubmitBlockers([]);
                setSubmitOpen(true);
              }}
            >
              <Send className="h-5 w-5" aria-hidden />
              Odevzdat…
            </button>
          )}
          {!isDocument ? (
            <button
              type="button"
              className={`${primaryButton} flex-1`}
              aria-pressed={cameraOn}
              onClick={() => {
                if (!cameraOn) {
                  setTab("rooms");
                  // Stav a kamera pod záložkami — na telefonu je posunout na obrazovku.
                  requestAnimationFrame(() => scanAreaRef.current?.scrollIntoView({ block: "start" }));
                }
                setCameraOn(!cameraOn);
              }}
            >
              {cameraOn ? <CameraOff className="h-5 w-5" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
              {cameraOn ? "Vypnout kameru" : "Skenovat"}
            </button>
          ) : null}
        </div>
      ) : null}

      <CountDialog
        key={countLine ? `count-${countLine.id}` : "count-none"}
        line={countLine}
        busy={countBusy}
        error={countError}
        onSave={(value) => void saveCount(value)}
        onCancel={() => setCountLine(null)}
      />
      <ManualFindDialog
        open={manualOpen}
        lines={lines}
        openRoomName={openRoom?.name ?? null}
        busyLineId={manualBusyId}
        error={manualError}
        onFound={(line) => void manualFound(line)}
        onCancel={() => setManualOpen(false)}
      />
      <RoomSummaryDialog summary={roomSummary} onClose={() => setRoomSummary(null)} />
      <ExplainDialog
        key={explainLine ? `explain-${explainLine.id}` : "explain-none"}
        line={explainLine}
        busy={explainBusy}
        error={explainError}
        onSave={(text, proposed) => void saveExplanation(text, proposed)}
        onCancel={() => setExplainLine(null)}
      />
      <SubmitDialog
        open={submitOpen}
        counters={counters}
        lines={lines}
        busy={submitBusy}
        error={submitError}
        blockers={submitBlockers}
        onConfirm={() => void submit()}
        onCancel={() => setSubmitOpen(false)}
      />
    </div>
  );
}
