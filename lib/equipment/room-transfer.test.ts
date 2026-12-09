import { beforeEach, describe, expect, it, vi } from "vitest";

// Přesun uvnitř cizí transakce (převzetí stavu): stejné kontroly, zadané datum, audit v téže transakci.
const h = vi.hoisted(() => {
  const state = {
    item: { id: 11, room_id: 5 as number | null, status: "skladem" as string | null },
    room: { id: 80, name: "Kancelář", code: "1012", is_active: true as boolean | null },
  };
  const historyCreate = vi.fn(async (_args: { data: Record<string, unknown> }) => ({ id: 901 }));
  const historyUpdate = vi.fn(async ({ where, data }: { where: { id: number }; data: { protocol_number: string } }) => ({
    id: where.id,
    protocol_number: data.protocol_number,
  }));
  const itemUpdate = vi.fn(async () => ({}));
  const tx = {
    equipment_items: {
      findUnique: vi.fn(async () => (state.item ? { ...state.item } : null)),
      update: itemUpdate,
    },
    equipment_rooms: { findUnique: vi.fn(async () => (state.room ? { ...state.room } : null)) },
    equipment_location_history: { create: historyCreate, update: historyUpdate },
    audit_log: { create: vi.fn(async () => ({})) },
  };
  const audit = vi.fn<(params: unknown, db?: unknown) => Promise<void>>(async () => undefined);
  const notify = vi.fn(async () => undefined);
  return { state, tx, historyCreate, historyUpdate, itemUpdate, audit, notify };
});

vi.mock("@/lib/db", () => ({
  prisma: {
    ...h.tx,
    $transaction: vi.fn(async (fn: (t: typeof h.tx) => Promise<unknown>) => fn(h.tx)),
  },
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: (p: unknown, db?: unknown) => h.audit(p, db),
  logEquipmentAuditSafe: vi.fn(async () => undefined),
}));
vi.mock("@/lib/equipment-movement-notify", () => ({
  notifyEquipmentRoomTransfer: h.notify,
  notifyEquipmentRoomTransferBulk: vi.fn(async () => undefined),
}));

import type { PrismaTransactionClient } from "@/lib/db";
import {
  BULK_TRANSFER_FAILED_TEXT,
  RoomTransferError,
  roomTransferFailure,
  TRANSFER_FAILED_TEXT,
  transferEquipmentToRoom,
  transferInTx,
  transferManyEquipmentToRoom,
} from "./room-transfer";

const tx = h.tx as unknown as PrismaTransactionClient;

beforeEach(() => {
  vi.clearAllMocks();
  h.state.item = { id: 11, room_id: 5, status: "skladem" };
  h.state.room = { id: 80, name: "Kancelář", code: "1012", is_active: true };
});

describe("transferInTx", () => {
  it("zapíše historii se zadaným datem a protokol podle roku přesunu", async () => {
    const transferredAt = new Date("2026-09-30T00:00:00Z");
    const result = await transferInTx(tx, {
      equipmentId: 11,
      toRoomId: 80,
      userId: 3,
      source: "manual",
      notes: "  převzetí stavu  ",
      transferredAt,
    });

    expect(h.historyCreate).toHaveBeenCalledTimes(1);
    expect(h.historyCreate.mock.calls[0][0].data).toMatchObject({
      equipment_id: 11,
      from_room_id: 5,
      to_room_id: 80,
      transferred_by: 3,
      source: "manual",
      notes: "převzetí stavu",
      transferred_at: transferredAt,
    });
    expect(h.historyUpdate).toHaveBeenCalledWith({ where: { id: 901 }, data: { protocol_number: "PM-2026-901" } });
    expect(h.itemUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 11 }, data: expect.objectContaining({ room_id: 80 }) })
    );
    expect(result).toEqual({ historyId: 901, protocolNumber: "PM-2026-901", fromRoomId: 5, toRoomId: 80 });
  });

  it("audit zapisuje v téže transakci a bez notifikací", async () => {
    await transferInTx(tx, { equipmentId: 11, toRoomId: 80, userId: 3, source: "manual" });

    expect(h.audit).toHaveBeenCalledTimes(1);
    const [params, db] = h.audit.mock.calls[0];
    expect(db).toBe(tx);
    expect(params).toMatchObject({
      userId: 3,
      action: "room_transfer",
      tableName: "equipment_location_history",
      recordId: 901,
      detail: { historyId: 901, equipmentId: 11, fromRoomId: 5, toRoomId: 80, source: "manual" },
    });
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("bez zadaného data nechá transferred_at na teď a rok protokolu podle dneška", async () => {
    await transferInTx(tx, { equipmentId: 11, toRoomId: 80, userId: 3, source: "scan" });
    const data = h.historyCreate.mock.calls[0][0].data;
    expect(data.transferred_at).toBeInstanceOf(Date);
    expect(h.historyUpdate.mock.calls[0][0].data.protocol_number).toBe(`PM-${new Date().getFullYear()}-901`);
  });

  it("vyřazenou položku nepřesune", async () => {
    h.state.item = { id: 11, room_id: 5, status: "vyřazeno" };
    await expect(transferInTx(tx, { equipmentId: 11, toRoomId: 80, userId: 3, source: "manual" })).rejects.toThrow(
      "Vyřazený majetek nelze přesouvat"
    );
    expect(h.historyCreate).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("do stejné místnosti nepřesune", async () => {
    h.state.item = { id: 11, room_id: 80, status: "skladem" };
    await expect(transferInTx(tx, { equipmentId: 11, toRoomId: 80, userId: 3, source: "manual" })).rejects.toThrow(
      "Položka už je v této místnosti"
    );
    expect(h.itemUpdate).not.toHaveBeenCalled();
  });

  it("neaktivní cílová místnost → chyba", async () => {
    h.state.room = { id: 80, name: "Kancelář", code: "1012", is_active: false };
    await expect(transferInTx(tx, { equipmentId: 11, toRoomId: 80, userId: 3, source: "manual" })).rejects.toThrow(
      "Cílová místnost není aktivní"
    );
  });
});

describe("transferEquipmentToRoom (stávající volající)", () => {
  it("přesune v transakci, audit v ní a notifikuje jen se souhlasem", async () => {
    const result = await transferEquipmentToRoom({ equipmentId: 11, toRoomId: 80, userId: 3, source: "scan", notify: true });
    expect(result).toEqual({
      historyId: 901,
      protocolNumber: `PM-${new Date().getFullYear()}-901`,
      fromRoomId: 5,
      toRoomId: 80,
    });
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.notify).toHaveBeenCalledTimes(1);
    expect(h.notify).toHaveBeenCalledWith({
      historyId: 901,
      equipmentId: 11,
      fromRoomId: 5,
      toRoomId: 80,
      protocolNumber: `PM-${new Date().getFullYear()}-901`,
    });
  });

  it("bez souhlasu nenotifikuje", async () => {
    await transferEquipmentToRoom({ equipmentId: 11, toRoomId: 80, userId: 3, source: "manual" });
    expect(h.notify).not.toHaveBeenCalled();
  });
});

describe("chyby přesunu (doménové vs. nečekané)", () => {
  it("doménové chyby transferInTx jsou RoomTransferError s číslem položky", async () => {
    h.state.item = { id: 11, room_id: 80, status: "skladem" };
    const err = await transferInTx(tx, { equipmentId: 11, toRoomId: 80, userId: 3, source: "manual" }).catch((e) => e);
    expect(err).toBeInstanceOf(RoomTransferError);
    expect(err).toMatchObject({ message: "Položka už je v této místnosti", equipmentId: 11 });
  });

  it("hromadný přesun zastavený na doménové chybě nese počet už přesunutých položek", async () => {
    h.tx.equipment_items.findUnique.mockResolvedValueOnce({ id: 11, room_id: 5, status: "skladem" }).mockResolvedValueOnce(null);
    const err = await transferManyEquipmentToRoom({ equipmentIds: [11, 12, 13], toRoomId: 80, userId: 3 }).catch((e) => e);
    expect(err).toBeInstanceOf(RoomTransferError);
    expect(err).toMatchObject({ message: "Položka nenalezena", equipmentId: 12, transferredBefore: 1 });
    expect(roomTransferFailure(err, true)).toEqual({
      status: 400,
      error: "Položka nenalezena (položka #12). Přesunuto před chybou: 1, další položky zůstaly na místě.",
      log: false,
    });
  });

  it("roomTransferFailure: doménová → 400 s hláškou, jiná → 500 s obecným textem bez textu výjimky", () => {
    const domain = new RoomTransferError("Cílová místnost není aktivní", 11);
    expect(roomTransferFailure(domain, false)).toEqual({ status: 400, error: "Cílová místnost není aktivní", log: false });
    expect(roomTransferFailure(domain, true)).toEqual({
      status: 400,
      error: "Cílová místnost není aktivní (položka #11). Nic se nepřesunulo.",
      log: false,
    });
    const other = new Error("SENTINEL interní detail");
    expect(roomTransferFailure(other, false)).toEqual({ status: 500, error: TRANSFER_FAILED_TEXT, log: true });
    expect(roomTransferFailure(other, true)).toEqual({ status: 500, error: BULK_TRANSFER_FAILED_TEXT, log: true });
    // Obyčejná Error se stejným textem jako doménová není doménová (žádné porovnávání řetězců).
    expect(roomTransferFailure(new Error("Položka nenalezena"), false).status).toBe(500);
  });
});
