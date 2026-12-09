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
  if (!item) throw new Error("Položka nenalezena");
  if (item.status === "vyřazeno") throw new Error("Vyřazený majetek nelze přesouvat");

  const room = await tx.equipment_rooms.findUnique({
    where: { id: params.toRoomId },
    select: { id: true, name: true, code: true, is_active: true },
  });
  if (!room || !room.is_active) throw new Error("Cílová místnost není aktivní");
  if (item.room_id === params.toRoomId) {
    throw new Error("Položka už je v této místnosti");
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
