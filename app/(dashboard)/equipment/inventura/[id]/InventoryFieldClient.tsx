"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, CameraOff, CheckCheck, ChevronLeft, CircleAlert, DoorOpen, Search, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM } from "../../_components/EquipmentCodeBadge";
import { DIALOG_TOUCH } from "../../_components/EquipmentDialog";
import { QrCameraReader } from "../../_components/QrCameraReader";
import {
  TERRAIN_HINT,
  TERRAIN_INPUT,
  TERRAIN_LABEL,
  TERRAIN_OUTLINE,
  TERRAIN_PRIMARY,
} from "../../_components/TerrainScreen";
import { Button } from "../../_components/ui/Button";
import { Input, Label } from "../../_components/ui/Field";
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
import { FieldLineRow, LineRooms, StatusMessage, TERRAIN_ROW_BUTTON, type FieldMessage } from "./FieldUi";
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
 *
 * Vzhled (Task 14, artboard Inventura-teren): terénní jsou jen panely práce v místnostech (paleta B,
 * `data-module-variant="teren"`, vždy světlé, akce modré, červená jen „Chybí“, cíle ≥ 44 px, vstupy 16 px):
 * - horní panel inventury skenem (hlavička s proužkem značky, počítadla, hlášení, záložky, místnost, kamera,
 *   ruční kód, Má tu být, Místnosti skupiny),
 * - spodní lišta Hotovo v místnosti / Odevzdat… / Skenovat,
 * - terénní dialogy (zjištěný počet, najít ručně, souhrn místnosti).
 * Kancelářská část má běžné téma (následuje i tmavý režim): rozdíly (`DifferencesPanel`), inventura dokladem
 * (`DocumentPanel`, celá obrazovka bez terénu), vysvětlení rozdílu (revize) a odevzdání.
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
  /** Inventura skenem = práce v místnostech (terén, paleta B); inventura dokladem je kancelářská (běžné téma). */
  const terrain = !isDocument;
  const openSubmit = () => {
    setSubmitError("");
    setSubmitBlockers([]);
    setSubmitOpen(true);
  };
  const lineActions = (line: FieldViewLine) => {
    if (readOnly) return null;
    if (line.status === "missing") {
      return (
        <Button
          size="lg"
          className={TERRAIN_ROW_BUTTON}
          disabled={manualBusyId != null}
          onClick={() => void manualFound(line)}
        >
          {manualBusyId === line.id ? "Ukládám…" : line.isCounted ? "Zadat počet" : "Nalezeno ručně"}
        </Button>
      );
    }
    if (line.isCounted) {
      return (
        <Button size="lg" className={TERRAIN_ROW_BUTTON} onClick={() => openCount(line)}>
          {line.countedQty == null ? "Zadat počet" : "Změnit počet"}
        </Button>
      );
    }
    return null;
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col">
      {/* Horní panel: u inventury skenem terén (vždy světlý), u inventury dokladem běžné téma. */}
      <div data-module-variant={terrain ? "teren" : undefined} className="flex flex-col">
        <header
          className={cn(
            "border-b bg-[var(--mj-surface-raised)]",
            terrain ? "border-[color:var(--mj-ink)]" : "border-[color:var(--mj-line)]"
          )}
        >
          {terrain ? <div aria-hidden="true" data-terrain-stripe="" className="h-1.5 bg-[var(--mj-primary)]" /> : null}
          <div className="flex min-h-[52px] items-center px-2">
            <Link
              href="/equipment/inventura"
              className="inline-flex min-h-11 items-center gap-1 rounded-[var(--mj-radius-md)] pr-2 pl-1 text-[15px] leading-5 font-bold text-[var(--mj-ink)] no-underline hover:bg-[var(--mj-surface-sunken)]"
            >
              <ChevronLeft size={22} strokeWidth={2.25} aria-hidden="true" />
              Inventury
            </Link>
          </div>
        </header>

        <div className="flex flex-col gap-3 px-4 pt-3.5 pb-4">
          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-[20px] leading-[26px] font-extrabold break-words text-[var(--mj-ink)]">
              Inventura: {inventory.categoryName}
            </h1>
            {inventory.campaignName ? (
              <p className="m-0 text-[14px] leading-[19px] text-[var(--mj-ink-muted)]">{inventory.campaignName}</p>
            ) : null}
            <p className="m-0 text-[15px] leading-5 tabular-nums text-[var(--mj-ink)]">
              Nalezeno{" "}
              <strong>
                {counters.found} / {counters.expected}
              </strong>{" "}
              · zbývá {counters.remaining}
              {!isDocument && counters.roomsTotal > 0 ? ` · místností ${counters.roomsDone}/${counters.roomsTotal}` : ""}
              {counters.extra > 0 ? ` · navíc ${counters.extra}` : ""}
            </p>
          </div>

          {banner ? <StatusMessage terrain={terrain} message={banner} /> : null}
          {!readOnly && inventory.returnedNote ? (
            <StatusMessage
              terrain={terrain}
              message={{ tone: "warning", text: `Vráceno k doplnění: ${inventory.returnedNote}` }}
            />
          ) : null}

          <div
            ref={scanAreaRef}
            role="tablist"
            aria-label="Části inventury"
            className="flex scroll-mt-2 gap-6 border-b border-[color:var(--mj-line-strong)]"
          >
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
                className="-mb-px inline-flex min-h-12 cursor-pointer items-center gap-1.5 border-b-4 border-transparent bg-transparent px-1 text-[16px] leading-5 font-bold text-[var(--mj-ink-muted)] hover:text-[var(--mj-ink)] aria-selected:border-[color:var(--mj-action)] aria-selected:text-[var(--mj-ink)]"
              >
                {label}
                {key === "differences" && unexplained + uncounted > 0 && !readOnly ? (
                  <CircleAlert
                    className="h-[18px] w-[18px] shrink-0 text-[var(--mj-warning)]"
                    aria-label={uncounted > 0 ? "chybí vysvětlení nebo počet" : "chybí vysvětlení"}
                  />
                ) : null}
              </button>
            ))}
          </div>

          {/* Stav nad kamerou — se zapnutou kamerou je vše pod ní na telefonu mimo obrazovku. */}
          {status ? (
            <StatusMessage terrain={terrain} message={status}>
              {status.assignLineId != null && !readOnly ? (
                <Button
                  size={terrain ? "lg" : "md"}
                  className={terrain ? TERRAIN_ROW_BUTTON : DIALOG_TOUCH}
                  disabled={assignBusyId != null}
                  onClick={() => void assignRoom(status.assignLineId!)}
                >
                  {assignBusyId === status.assignLineId ? "Zapisuji…" : "Zapsat místnost"}
                </Button>
              ) : null}
            </StatusMessage>
          ) : null}

          {tab === "rooms" && !isDocument ? (
            <>
              {!readOnly ? (
                <>
                  {openRoom ? (
                    <div className="flex items-center gap-3 rounded-[var(--mj-radius-lg)] border-2 border-[color:var(--mj-ink)] bg-[var(--mj-surface-raised)] p-3">
                      <DoorOpen className="h-7 w-7 shrink-0 text-[var(--mj-ink)]" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="m-0 text-[13px] leading-[18px] font-bold text-[var(--mj-ink-muted)]">Otevřená místnost</p>
                        <p className="m-0 text-[18px] leading-6 font-black break-words text-[var(--mj-ink)]">
                          {openRoom.name}
                          {openRoom.code ? (
                            <span className="font-normal text-[var(--mj-ink-muted)]"> ({openRoom.code})</span>
                          ) : null}
                        </p>
                        <p className="m-0 text-[15px] leading-5 font-bold tabular-nums text-[var(--mj-ink)]">
                          {roomLines.length === 0 ? "Z vaší skupiny tu nic být nemá" : `Zbývá ${roomRemaining} z ${roomLines.length}`}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p
                      className={cn(
                        TERRAIN_HINT,
                        "rounded-[var(--mj-radius-lg)] border-2 border-[color:var(--mj-line-strong)] bg-[var(--mj-surface-raised)] p-3"
                      )}
                    >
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
                    className="flex flex-col gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (busyRef.current) return;
                      void handleCode(manual);
                      setManual("");
                    }}
                  >
                    <Label htmlFor="inv-manual" className={TERRAIN_LABEL}>
                      Ruční zadání kódu
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="inv-manual"
                        className={cn(TERRAIN_INPUT, "min-w-0 flex-1 font-mono")}
                        value={manual}
                        onChange={(e) => setManual(e.target.value)}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        disabled={scanBusy}
                        className={cn("w-[72px] shrink-0 px-0", TERRAIN_PRIMARY)}
                      >
                        {scanBusy ? "…" : "OK"}
                      </Button>
                    </div>
                    <p className={TERRAIN_HINT}>{EQUIPMENT_MANUAL_CODE_HINT_WITH_ROOM}</p>
                  </form>
                  <Button
                    size="lg"
                    className={cn("w-full", TERRAIN_OUTLINE)}
                    onClick={() => {
                      setManualError("");
                      setManualOpen(true);
                    }}
                  >
                    <Search className="h-[18px] w-[18px]" aria-hidden />
                    Najít ručně (položka bez štítku)
                  </Button>
                </>
              ) : null}

              {openRoom && !readOnly ? (
                <section aria-labelledby="inv-room-heading" className="flex flex-col">
                  <h2
                    id="inv-room-heading"
                    className="m-0 mt-1.5 mb-1 text-[17px] leading-6 font-extrabold text-[var(--mj-ink)]"
                  >
                    Má tu být ({roomLines.length})
                  </h2>
                  {roomLines.length === 0 ? (
                    <p className={TERRAIN_HINT}>Z vaší skupiny tu nic být nemá.</p>
                  ) : (
                    <ul className="m-0 list-none border-b border-[color:var(--mj-line-strong)] p-0">
                      {roomLines.map((line) => (
                        <FieldLineRow
                          key={line.id}
                          terrain
                          line={line}
                          detail={<LineRooms terrain line={line} />}
                          actions={lineActions(line)}
                        />
                      ))}
                    </ul>
                  )}
                  {foundHereFromElsewhere.length > 0 ? (
                    <>
                      <h3 className="m-0 mt-2.5 mb-1 text-[16px] leading-[22px] font-extrabold text-[var(--mj-ink)]">
                        Nalezeno tu navíc ({foundHereFromElsewhere.length})
                      </h3>
                      <ul className="m-0 list-none border-b border-[color:var(--mj-line-strong)] p-0">
                        {foundHereFromElsewhere.map((line) => (
                          <FieldLineRow
                            key={line.id}
                            terrain
                            line={line}
                            detail={<LineRooms terrain line={line} />}
                            actions={lineActions(line)}
                          />
                        ))}
                      </ul>
                    </>
                  ) : null}
                </section>
              ) : null}

              <section aria-labelledby="inv-rooms-heading" className="flex flex-col gap-2">
                <h2 id="inv-rooms-heading" className="m-0 mt-1.5 text-[17px] leading-6 font-extrabold text-[var(--mj-ink)]">
                  Místnosti skupiny
                </h2>
                <RoomsPanel groups={groups} openRoomId={openRoom?.id ?? null} />
              </section>
            </>
          ) : null}
        </div>
      </div>

      {/* Kancelářská část (běžné téma): inventura dokladem a rozdíly. */}
      {tab === "rooms" && isDocument ? (
        <div className="px-4 pb-4">
          <DocumentPanel lines={lines} readOnly={readOnly} onVerify={verifyDocuments} />
        </div>
      ) : null}
      {tab === "differences" ? (
        <div className="px-4 pt-1 pb-4">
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
        </div>
      ) : null}

      {!readOnly ? (
        <div data-module-variant={terrain ? "teren" : undefined} className="sticky bottom-0 z-10">
          <div
            className={cn(
              "flex gap-2.5 border-t bg-[var(--mj-surface-raised)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
              terrain ? "border-[color:var(--mj-ink)]" : "border-[color:var(--mj-line)]"
            )}
          >
            {!isDocument && openRoom && tab === "rooms" ? (
              <Button
                size="lg"
                className={cn("flex-[1.3] px-2.5", TERRAIN_OUTLINE)}
                disabled={scanBusy}
                onClick={() => void closeRoom()}
              >
                <CheckCheck className="h-5 w-5" aria-hidden />
                Hotovo v místnosti
              </Button>
            ) : terrain ? (
              <Button size="lg" className={cn("flex-[1.3] px-2.5", TERRAIN_OUTLINE)} onClick={openSubmit}>
                <Send className="h-5 w-5" aria-hidden />
                Odevzdat…
              </Button>
            ) : (
              // Inventura dokladem: jediná červená hlavní akce obrazovky je „Ověřit dokladem“ v panelu.
              <Button className={cn("flex-1", DIALOG_TOUCH)} onClick={openSubmit}>
                <Send className="h-4 w-4" aria-hidden />
                Odevzdat…
              </Button>
            )}
            {!isDocument ? (
              <Button
                variant="primary"
                size="lg"
                className={cn("flex-1 px-2.5", TERRAIN_PRIMARY)}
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
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Terénní dialogy práce v místnostech: vždy pod variantou terénu (světlé, 44px tlačítka, vstupy 16 px). */}
      <div data-module-variant="teren">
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
      </div>
      {/* Kancelářské dialogy (revize a odevzdání): běžné téma. */}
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
