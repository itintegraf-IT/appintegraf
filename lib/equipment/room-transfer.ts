import { prisma, type PrismaTransactionClient } from "@/lib/db";
import { logEquipmentAudit } from "@/lib/equipment/audit";
import { notifyEquipmentRoomTransfer, notifyEquipmentRoomTransferBulk } from "@/lib/equipment-movement-notify";

export type TransferSource = "scan" | "manual" | "bulk";

export type TransferResult = {
  historyId: number;
  protocolNumber: string;
  fromRoomId: number | null;
  toRoomId: number;
};

/**
 * Očekávaná chyba přesunu (položka není, je vyřazená, místnost není aktivní, už tam je).
 * Jen její česká hláška smí ke klientovi (400); jiné chyby routy logují a vrací obecný text.
 */
export class RoomTransferError extends Error {
  /** Hromadný přesun: kolik položek se přesunulo před touto chybou (každá ve vlastní transakci). */
  transferredBefore = 0;

  constructor(
    message: string,
    readonly equipmentId: number
  ) {
    super(message);
    this.name = "RoomTransferError";
  }
}

/** Přesun jedné položky běží v jedné transakci — po chybě se nic nezměnilo. */
export const TRANSFER_FAILED_TEXT = "Přesun se nepodařilo uložit. Nic se nezměnilo.";
/** Hromadný přesun: každá položka ve vlastní transakci — položky před chybou už mohou být přesunuté. */
export const BULK_TRANSFER_FAILED_TEXT =
  "Přesun se nepodařilo dokončit. Položky před chybou se mohly přesunout — zkontrolujte jejich místnost.";

/**
 * Odpověď routy na chybu přesunu: `RoomTransferError` → 400 s její hláškou (u hromadného přesunu
 * s číslem položky a tím, co se stihlo přesunout), cokoli jiného → 500 s obecným textem
 * (`log: true` = volající chybu zaloguje; text výjimky klientovi nikdy nejde).
 */
export function roomTransferFailure(e: unknown, bulk: boolean): { status: 400 | 500; error: string; log: boolean } {
  if (!(e instanceof RoomTransferError)) {
    return { status: 500, error: bulk ? BULK_TRANSFER_FAILED_TEXT : TRANSFER_FAILED_TEXT, log: true };
  }
  if (!bulk) return { status: 400, error: e.message, log: false };
  const done =
    e.transferredBefore > 0
      ? `Přesunuto před chybou: ${e.transferredBefore}, další položky zůstaly na místě.`
      : "Nic se nepřesunulo.";
  return { status: 400, error: `${e.message} (položka #${e.equipmentId}). ${done}`, log: false };
}

/** Číslo protokolu přesunu: rok podle data přesunu (výchozí dnes) + ID řádku historie. */
function protocolNumberFor(id: number, at: Date = new Date()): string {
  return `PM-${at.getFullYear()}-${id}`;
}

export type TransferInTxParams = {
  equipmentId: number;
  toRoomId: number;
  userId: number;
  source: TransferSource;
  notes?: string | null;
  /** Datum přesunu (např. převzetí stavu k 30. 9.); chybí = teď. Určuje i rok v čísle protokolu. */
  transferredAt?: Date;
};

/**
 * Přesun do místnosti uvnitř transakce volajícího: kontroly, update položky, historie s protokolem
 * a audit v téže transakci (selhání auditu přesun vrátí). Notifikace neposílá — to je věc volajícího.
 */
export async function transferInTx(tx: PrismaTransactionClient, params: TransferInTxParams): Promise<TransferResult> {
  const item = await tx.equipment_items.findUnique({
    where: { id: params.equipmentId },
    select: { id: true, room_id: true, status: true },
  });
  if (!item) throw new RoomTransferError("Položka nenalezena", params.equipmentId);
  if (item.status === "vyřazeno") throw new RoomTransferError("Vyřazený majetek nelze přesouvat", params.equipmentId);

  const room = await tx.equipment_rooms.findUnique({
    where: { id: params.toRoomId },
    select: { id: true, name: true, code: true, is_active: true },
  });
  if (!room || !room.is_active) throw new RoomTransferError("Cílová místnost není aktivní", params.equipmentId);
  if (item.room_id === params.toRoomId) {
    throw new RoomTransferError("Položka už je v této místnosti", params.equipmentId);
  }

  const fromRoomId = item.room_id;
  const locationText = [room.code, room.name].filter(Boolean).join(" – ");
  const transferredAt = params.transferredAt ?? new Date();

  await tx.equipment_items.update({
    where: { id: params.equipmentId },
    data: {
      room_id: params.toRoomId,
      location: locationText,
      updated_at: new Date(),
    },
  });

  const row = await tx.equipment_location_history.create({
    data: {
      equipment_id: params.equipmentId,
      from_room_id: fromRoomId,
      to_room_id: params.toRoomId,
      transferred_by: params.userId,
      transferred_at: transferredAt,
      source: params.source,
      notes: params.notes?.trim() || null,
    },
  });

  const history = await tx.equipment_location_history.update({
    where: { id: row.id },
    data: { protocol_number: protocolNumberFor(row.id, transferredAt) },
  });

  await logEquipmentAudit(
    {
      userId: params.userId,
      action: "room_transfer",
      tableName: "equipment_location_history",
      recordId: history.id,
      detail: {
        historyId: history.id,
        equipmentId: params.equipmentId,
        fromRoomId,
        toRoomId: params.toRoomId,
        source: params.source,
        protocolNumber: history.protocol_number,
      },
    },
    tx
  );

  return {
    historyId: history.id,
    protocolNumber: history.protocol_number ?? protocolNumberFor(history.id, transferredAt),
    fromRoomId,
    toRoomId: params.toRoomId,
  };
}

export async function transferEquipmentToRoom(params: {
  equipmentId: number;
  toRoomId: number;
  userId: number;
  source: TransferSource;
  notes?: string | null;
  /** Explicitní souhlas s odesláním notifikace; chybí/false = neposílat */
  notify?: boolean;
}): Promise<TransferResult> {
  const result = await prisma.$transaction((tx) =>
    transferInTx(tx, {
      equipmentId: params.equipmentId,
      toRoomId: params.toRoomId,
      userId: params.userId,
      source: params.source,
      notes: params.notes,
    })
  );

  if (params.notify === true) {
    void notifyEquipmentRoomTransfer({
      historyId: result.historyId,
      equipmentId: params.equipmentId,
      fromRoomId: result.fromRoomId,
      toRoomId: result.toRoomId,
      protocolNumber: result.protocolNumber,
    });
  }

  return result;
}

export async function transferManyEquipmentToRoom(params: {
  equipmentIds: number[];
  toRoomId: number;
  userId: number;
  notes?: string | null;
  notify?: boolean;
}): Promise<TransferResult[]> {
  const done: { equipmentId: number; result: TransferResult }[] = [];
  try {
    for (const equipmentId of params.equipmentIds) {
      const result = await transferEquipmentToRoom({
        equipmentId,
        toRoomId: params.toRoomId,
        userId: params.userId,
        source: "bulk",
        notes: params.notes,
        notify: false,
      });
      done.push({ equipmentId, result });
    }
  } catch (e) {
    if (e instanceof RoomTransferError) e.transferredBefore = done.length;
    throw e;
  } finally {
    // Jedna souhrnná notifikace za dávku (i za přesunuté kusy, když se dávka zastavila na chybě).
    if (params.notify === true && done.length === 1) {
      const [{ equipmentId, result }] = done;
      void notifyEquipmentRoomTransfer({ ...result, equipmentId });
    } else if (params.notify === true && done.length > 1) {
      void notifyEquipmentRoomTransferBulk({
        transfers: done.map(({ equipmentId, result }) => ({ historyId: result.historyId, equipmentId })),
        toRoomId: params.toRoomId,
      });
    }
  }
  return done.map((d) => d.result);
}
