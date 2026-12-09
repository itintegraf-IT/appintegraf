/**
 * Inventura skupiny v terénu — zápisy do DB pro `POST /api/equipment/inventories/[id]/field`.
 * Každá funkce běží uvnitř `prisma.$transaction` a dostává klienta transakce. Nejdřív vždy
 * `lockFieldInventory` (zámek řádku inventury + kontrola stavu), pak teprve čtení a zápis řádků,
 * takže dva telefony v jedné inventuře se seřadí a opakovaný sken nic nezdvojí.
 */

import { Prisma } from "@prisma/client";
import type { PrismaTransactionClient } from "@/lib/db";
import { EQUIPMENT_ITEM_STATUS } from "@/lib/equipment-status";
import { logEquipmentAudit } from "@/lib/equipment/audit";
import { equipmentFileUrl } from "@/lib/equipment/file-url";
import {
  FIELD_ERROR_CODES,
  decideFieldScan,
  isCountedLine,
  type FieldScanDecision,
} from "@/lib/equipment/inventory-field";
import { TRANSFER_SOURCE_INVENTORY } from "@/lib/equipment/transfer-source";

type Db = PrismaTransactionClient;

export type FieldLine = {
  id: number;
  itemId: number;
  name: string;
  assetTag: string | null;
  photoUrl: string | null;
  status: string;
  expectedRoomName: string | null;
  foundRoomName: string | null;
  expectedQty: number | null;
  countedQty: number | null;
  /** Počítaná položka (`isCountedLine`) — obrazovka podle toho nabízí zadání počtu. */
  isCounted: boolean;
};

/** Výsledek akce: HTTP stav + tělo odpovědi (chyby česky, s `field` u neplatného vstupu). */
export type FieldActionResult = { status: number; body: Record<string, unknown> };

export type FieldInventory = { id: number; categoryId: number; method: string };

const ok = (body: Record<string, unknown>): FieldActionResult => ({ status: 200, body });
const fail = (status: number, error: string, field?: string): FieldActionResult => ({
  status,
  body: field ? { error, field } : { error },
});

const LINE_INCLUDE = {
  equipment_items: { select: { id: true, name: true, asset_tag: true, cover_file_id: true, quantity: true, room_id: true } },
  expected_room: { select: { name: true } },
  found_room: { select: { name: true } },
} satisfies Prisma.equipment_inventory_linesInclude;

type LineWithRelations = Prisma.equipment_inventory_linesGetPayload<{ include: typeof LINE_INCLUDE }>;

export function toFieldLine(line: LineWithRelations): FieldLine {
  const item = line.equipment_items;
  return {
    id: line.id,
    itemId: item.id,
    name: item.name,
    assetTag: item.asset_tag ?? null,
    photoUrl: item.cover_file_id != null ? equipmentFileUrl(item.id, item.cover_file_id) : null,
    status: line.line_status,
    expectedRoomName: line.expected_room?.name ?? null,
    foundRoomName: line.found_room?.name ?? null,
    expectedQty: line.expected_qty ?? null,
    countedQty: line.counted_qty ?? null,
    isCounted: lineIsCounted(line),
  };
}

function lineIsCounted(line: LineWithRelations): boolean {
  return isCountedLine({ expectedQty: line.expected_qty ?? null, itemQuantity: line.equipment_items.quantity });
}

/** Stav řádku, který akce mění — do `oldValues` auditu. */
function lineState(line: LineWithRelations) {
  return {
    line_status: line.line_status,
    found_room_id: line.found_room_id,
    found_method: line.found_method,
    scanned_at: line.scanned_at,
    scanned_by: line.scanned_by,
    counted_qty: line.counted_qty,
  };
}

const STATUS_BLOCKED: Record<string, string> = {
  submitted: "Inventura je odevzdaná",
  approved: "Inventura je schválená",
};

/**
 * Zamkne řádek inventury (`FOR UPDATE`) a ověří, že probíhá. Musí být prvním příkazem transakce.
 * Vrací chybu, nebo metodu inventury přečtenou pod zámkem.
 */
export async function lockFieldInventory(
  tx: Db,
  inventoryId: number
): Promise<{ error: FieldActionResult } | { method: string }> {
  const rows = await tx.$queryRaw<{ id: number; status: string; method: string }[]>`
    SELECT id, status, method FROM equipment_inventories WHERE id = ${inventoryId} FOR UPDATE`;
  if (rows.length === 0) return { error: fail(404, "Inventura nenalezena") };
  const status = rows[0].status;
  if (status !== "in_progress") {
    return { error: fail(409, STATUS_BLOCKED[status] ?? "Inventura neprobíhá") };
  }
  return { method: rows[0].method };
}

async function openSessions(tx: Db, inventoryId: number) {
  return tx.equipment_inventory_room_sessions.findMany({
    where: { inventory_id: inventoryId, closed_at: null },
    include: { room: { select: { name: true } } },
    orderBy: { id: "desc" },
  });
}

async function openRoomId(tx: Db, inventoryId: number): Promise<number | null> {
  const [session] = await openSessions(tx, inventoryId);
  return session?.room_id ?? null;
}

async function lineInInventory(tx: Db, inventoryId: number, lineId: number) {
  return tx.equipment_inventory_lines.findFirst({
    where: { id: lineId, inventory_id: inventoryId },
    include: LINE_INCLUDE,
  });
}

const LINE_NOT_FOUND = () => fail(404, "Řádek inventury nenalezen", "lineId");

/** 409 s kódem `room_changed`: obrazovka ukazuje jinou otevřenou místnost než server. */
export const ROOM_CHANGED_MESSAGE ="Místnost se mezitím změnila na jiném zařízení. Obrazovka se obnoví.";

/**
 * Kontrola zobrazené místnosti (`roomId` z obrazovky): akce míří na místnost, kterou uživatel vidí.
 * Bez `roomId` (`undefined`) se nekontroluje nic (zpětná kompatibilita). Volá se v transakci po
 * zámku inventury, takže mezi kontrolou a zápisem jinou místnost nikdo neotevře.
 */
async function roomChanged(
  tx: Db,
  inv: FieldInventory,
  expectedRoomId: number | undefined
): Promise<FieldActionResult | null> {
  if (expectedRoomId === undefined) return null;
  const current = await openRoomId(tx, inv.id);
  if (current === expectedRoomId) return null;
  return { status: 409, body: { error: ROOM_CHANGED_MESSAGE, code: FIELD_ERROR_CODES.roomChanged } };
}

/**
 * Stav chybějícího řádku po ručním nálezu (ruční nález, počet > 0) — stejné rozlišení místnosti
 * jako sken (`decideFieldScan`): v jiné než očekávané otevřené místnosti „nalezeno jinde“,
 * jinak (očekávaná místnost, bez očekávané místnosti, nic neotevřeno) „nalezeno“.
 */
function manualFoundStatus(
  inv: FieldInventory,
  line: { id: number; equipment_id: number; expected_room_id: number | null },
  openRoomId: number | null
): "found" | "unexpected" {
  const decision = decideFieldScan({
    inventoryCategoryId: inv.categoryId,
    openRoomId,
    item: { id: line.equipment_id, category_id: inv.categoryId, room_id: null, quantity: 1 },
    line: { id: line.id, line_status: "missing", expected_room_id: line.expected_room_id },
  });
  return "status" in decision && decision.status === "unexpected" ? "unexpected" : "found";
}

/** Otevře místnost (předchozí otevřená místnost téže inventury se zavře). */
export async function fieldRoomOpen(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  roomId: number
): Promise<FieldActionResult> {
  const room = await tx.equipment_rooms.findUnique({ where: { id: roomId }, select: { id: true, name: true } });
  if (!room) return fail(404, "Místnost nenalezena", "code");

  const open = await openSessions(tx, inv.id);
  const reuse = open.find((s) => s.room_id === roomId) ?? null;
  const toClose = open.filter((s) => s.id !== reuse?.id).map((s) => s.id);
  const now = new Date();
  if (toClose.length > 0) {
    await tx.equipment_inventory_room_sessions.updateMany({
      where: { id: { in: toClose } },
      data: { closed_at: now },
    });
  }
  const session =
    reuse ??
    (await tx.equipment_inventory_room_sessions.create({
      data: { inventory_id: inv.id, room_id: roomId, opened_by: userId, opened_at: now },
    }));

  if (!reuse || toClose.length > 0) {
    await logEquipmentAudit(
      {
        userId,
        action: "inventory_room_open",
        tableName: "equipment_inventory_room_sessions",
        recordId: session.id,
        oldValues: { openSessionIds: open.map((s) => s.id) },
        detail: { inventoryId: inv.id, roomId, sessionId: session.id, closedSessionIds: toClose, reused: reuse != null },
      },
      tx
    );
  }

  const expected = await tx.equipment_inventory_lines.findMany({
    where: { inventory_id: inv.id, expected_room_id: roomId },
    include: LINE_INCLUDE,
    orderBy: { id: "asc" },
  });
  const body: Record<string, unknown> = {
    session: { id: session.id, roomId, roomName: room.name },
    expected: expected.map(toFieldLine),
  };
  if (expected.length === 0) body.message = "Z vaší skupiny tu nic být nemá";
  return ok(body);
}

/** Zavře otevřenou místnost a vrátí souhrn: kolik je tu nalezeno a co z očekávaného chybí. */
export async function fieldRoomClose(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  expectedRoomId?: number
): Promise<FieldActionResult> {
  const changed = await roomChanged(tx, inv, expectedRoomId);
  if (changed) return changed;
  const [session] = await openSessions(tx, inv.id);
  if (!session) return fail(409, "Žádná místnost není otevřená.");
  const roomId = session.room_id;

  const found = await tx.equipment_inventory_lines.count({
    where: {
      inventory_id: inv.id,
      line_status: { not: "missing" },
      OR: [{ expected_room_id: roomId }, { found_room_id: roomId, scanned_at: { gte: session.opened_at } }],
    },
  });
  const missing = await tx.equipment_inventory_lines.findMany({
    where: { inventory_id: inv.id, expected_room_id: roomId, line_status: "missing" },
    include: LINE_INCLUDE,
    orderBy: { id: "asc" },
  });

  const now = new Date();
  await tx.equipment_inventory_room_sessions.update({ where: { id: session.id }, data: { closed_at: now } });
  await logEquipmentAudit(
    {
      userId,
      action: "inventory_room_close",
      tableName: "equipment_inventory_room_sessions",
      recordId: session.id,
      oldValues: { closed_at: null },
      detail: { inventoryId: inv.id, roomId, closed_at: now, found, missing: missing.length },
    },
    tx
  );
  return ok({ summary: { found, missing: missing.map(toFieldLine) } });
}

/** Sken položky v otevřené místnosti (rozhodnutí v čisté `decideFieldScan`). */
export async function fieldScan(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  itemId: number,
  expectedRoomId?: number
): Promise<FieldActionResult> {
  const changed = await roomChanged(tx, inv, expectedRoomId);
  if (changed) return changed;
  const item = await tx.equipment_items.findUnique({
    where: { id: itemId },
    select: { id: true, category_id: true, room_id: true, quantity: true },
  });
  if (!item) return fail(404, "Položka nenalezena", "code");

  const roomId = await openRoomId(tx, inv.id);
  const existing = await tx.equipment_inventory_lines.findUnique({
    where: { inventory_id_equipment_id: { inventory_id: inv.id, equipment_id: item.id } },
    include: LINE_INCLUDE,
  });
  const decision: FieldScanDecision = decideFieldScan({
    inventoryCategoryId: inv.categoryId,
    openRoomId: roomId,
    item,
    line: existing,
  });

  const already = (line: LineWithRelations): FieldActionResult =>
    ok({
      decision: "already",
      line: toFieldLine(line),
      requiresCount: isCountedLine({ expectedQty: line.expected_qty ?? null, itemQuantity: item.quantity }) && line.counted_qty == null,
    });

  switch (decision.kind) {
    case "no_room_open":
      return fail(400, "Nejdřív naskenujte QR místnosti");

    case "other_category": {
      const category = await tx.equipment_categories.findUnique({
        where: { id: decision.categoryId },
        select: { name: true, users_responsible: { select: { first_name: true, last_name: true } } },
      });
      const person = category?.users_responsible;
      return ok({
        decision: "other_category",
        categoryName: category?.name ?? null,
        responsibleName: person ? `${person.first_name} ${person.last_name}`.trim() : null,
      });
    }

    case "already":
      return already(existing!);

    case "extra": {
      const now = new Date();
      let created: LineWithRelations;
      try {
        created = await tx.equipment_inventory_lines.create({
          data: {
            inventory_id: inv.id,
            equipment_id: item.id,
            line_status: "extra",
            expected_room_id: item.room_id,
            expected_qty: item.quantity,
            found_room_id: roomId,
            found_method: "scan",
            scanned_at: now,
            scanned_by: userId,
          },
          include: LINE_INCLUDE,
        });
      } catch (e) {
        // Souběžný sken téže položky řádek právě založil → chová se jako opakovaný sken.
        if ((e as { code?: string })?.code !== "P2002") throw e;
        const line = await tx.equipment_inventory_lines.findUnique({
          where: { inventory_id_equipment_id: { inventory_id: inv.id, equipment_id: item.id } },
          include: LINE_INCLUDE,
        });
        if (!line) throw e;
        return already(line);
      }
      await logEquipmentAudit(
        {
          userId,
          action: "inventory_scan",
          tableName: "equipment_inventory_lines",
          recordId: created.id,
          oldValues: { line: null },
          detail: {
            inventoryId: inv.id,
            equipmentId: item.id,
            decision: decision.kind,
            line_status: "extra",
            found_room_id: roomId,
            found_method: "scan",
          },
        },
        tx
      );
      return ok({ decision: "extra", line: toFieldLine(created), requiresCount: decision.requiresCount });
    }

    case "found":
    case "found_elsewhere":
    case "found_no_room": {
      const line = existing!;
      const now = new Date();
      const res = await tx.equipment_inventory_lines.updateMany({
        where: { id: line.id, line_status: "missing" },
        data: {
          line_status: decision.status,
          found_room_id: roomId,
          found_method: "scan",
          scanned_at: now,
          scanned_by: userId,
        },
      });
      const updated = (await lineInInventory(tx, inv.id, line.id))!;
      if (res.count !== 1) return already(updated);
      await logEquipmentAudit(
        {
          userId,
          action: "inventory_scan",
          tableName: "equipment_inventory_lines",
          recordId: line.id,
          oldValues: lineState(line),
          detail: {
            inventoryId: inv.id,
            equipmentId: item.id,
            decision: decision.kind,
            line_status: decision.status,
            found_room_id: roomId,
            found_method: "scan",
            scanned_at: now,
            scanned_by: userId,
          },
        },
        tx
      );
      return ok({ decision: decision.kind, line: toFieldLine(updated), requiresCount: decision.requiresCount });
    }
  }
}

/**
 * Zjištěný počet u řádku. 0 = chybí (údaje o nálezu se vymažou; u řádku navíc 400); počet > 0
 * u chybějícího řádku = nalezeno ručně (v otevřené místnosti, je-li, s rozlišením „nalezeno jinde“);
 * u už zjištěného řádku se mění jen počet.
 */
export async function fieldCount(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  lineId: number,
  countedQty: number,
  expectedRoomId?: number
): Promise<FieldActionResult> {
  const changed = await roomChanged(tx, inv, expectedRoomId);
  if (changed) return changed;
  const line = await lineInInventory(tx, inv.id, lineId);
  if (!line) return LINE_NOT_FOUND();

  if (!lineIsCounted(line)) {
    // Kusová položka se jen najde (sken / ručně); „jiný počet“ u ní nevzniká.
    return fail(400, "Počet se zadává jen u počítané položky (evidované množství větší než 1).", "countedQty");
  }
  if (countedQty === 0 && line.line_status === "extra") {
    // Řádek navíc vznikl jen skenem — položka fyzicky je; „chybí“ by ji v soupisu zkreslilo.
    return fail(400, "Položka navíc byla fyzicky nalezena — počet musí být alespoň 1.", "countedQty");
  }

  let data: Prisma.equipment_inventory_linesUncheckedUpdateInput;
  if (countedQty === 0) {
    data = {
      counted_qty: 0,
      line_status: "missing",
      found_room_id: null,
      found_method: null,
      scanned_at: null,
      scanned_by: null,
    };
  } else if (line.line_status === "missing") {
    const roomId = await openRoomId(tx, inv.id);
    data = {
      counted_qty: countedQty,
      line_status: manualFoundStatus(inv, line, roomId),
      found_method: "manual",
      found_room_id: roomId,
      scanned_at: new Date(),
      scanned_by: userId,
    };
  } else {
    data = { counted_qty: countedQty };
  }

  const updated = await tx.equipment_inventory_lines.update({ where: { id: line.id }, data, include: LINE_INCLUDE });
  await logEquipmentAudit(
    {
      userId,
      action: "inventory_count",
      tableName: "equipment_inventory_lines",
      recordId: line.id,
      oldValues: lineState(line),
      detail: { inventoryId: inv.id, ...lineState(updated) },
    },
    tx
  );
  return ok({ line: toFieldLine(updated) });
}

/** Ruční nález chybějícího řádku (bez skenu štítku). */
export async function fieldManualFound(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  lineId: number,
  expectedRoomId?: number
): Promise<FieldActionResult> {
  const changed = await roomChanged(tx, inv, expectedRoomId);
  if (changed) return changed;
  const line = await lineInInventory(tx, inv.id, lineId);
  if (!line) return LINE_NOT_FOUND();
  const roomId = await openRoomId(tx, inv.id);
  if (line.line_status !== "missing") {
    // Opakování po ztracené odpovědi: řádek už je nalezený ručně v téže místnosti → úspěch bez zápisu.
    if (line.found_method === "manual" && line.found_room_id === roomId) return ok({ line: toFieldLine(line) });
    return fail(409, "Položka už je zjištěná.");
  }

  const updated = await tx.equipment_inventory_lines.update({
    where: { id: line.id },
    data: {
      line_status: manualFoundStatus(inv, line, roomId),
      found_method: "manual",
      found_room_id: roomId,
      scanned_at: new Date(),
      scanned_by: userId,
    },
    include: LINE_INCLUDE,
  });
  await logEquipmentAudit(
    {
      userId,
      action: "inventory_manual_found",
      tableName: "equipment_inventory_lines",
      recordId: line.id,
      oldValues: lineState(line),
      detail: { inventoryId: inv.id, ...lineState(updated) },
    },
    tx
  );
  return ok({ line: toFieldLine(updated) });
}

/**
 * Ověření řádků dokladem (inventura s `method "document"`): poznámka = doklad. Ověřuje jen chybějící
 * řádky; řádky už ověřené dokladem projdou beze změny (opakování po ztracené odpovědi nic nezdvojí),
 * řádky zjištěné jinak (sken, ručně, navíc) se nepřepíší — vrátí se v `skippedLineIds`.
 * Když z výběru nejde ověřit nic a nic není ověřené dokladem → 409.
 */
export async function fieldDocumentVerify(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  lineIds: number[],
  note: string
): Promise<FieldActionResult> {
  if (inv.method !== "document") {
    return fail(400, "Ověření dokladem jde jen u inventury dokladem.");
  }
  const lines = await tx.equipment_inventory_lines.findMany({
    where: { id: { in: lineIds }, inventory_id: inv.id },
    include: LINE_INCLUDE,
  });
  if (lines.length !== lineIds.length) {
    return fail(400, "Některé vybrané řádky do této inventury nepatří.", "lineIds");
  }

  const toVerify = lines.filter((l) => l.line_status === "missing");
  const alreadyVerified = lines.filter((l) => l.line_status === "found" && l.found_method === "document");
  const skippedLineIds = lines
    .filter((l) => !toVerify.includes(l) && !alreadyVerified.includes(l))
    .map((l) => l.id)
    .sort((a, b) => a - b);
  if (toVerify.length === 0 && alreadyVerified.length === 0) {
    return fail(409, "Vybrané položky už jsou zjištěné jinak — dokladem jde ověřit jen chybějící.");
  }

  const verifyIds = toVerify.map((l) => l.id).sort((a, b) => a - b);
  if (verifyIds.length > 0) {
    const now = new Date();
    await tx.equipment_inventory_lines.updateMany({
      where: { id: { in: verifyIds }, inventory_id: inv.id, line_status: "missing" },
      data: { line_status: "found", found_method: "document", notes: note, scanned_at: now, scanned_by: userId },
    });
    await logEquipmentAudit(
      {
        userId,
        action: "inventory_document_verify",
        tableName: "equipment_inventory_lines",
        oldValues: {
          lines: Object.fromEntries(
            toVerify.map((l) => [
              l.id,
              {
                line_status: l.line_status,
                found_method: l.found_method,
                notes: l.notes,
                scanned_at: l.scanned_at,
                scanned_by: l.scanned_by,
              },
            ])
          ),
        },
        detail: {
          inventoryId: inv.id,
          lineIds: verifyIds,
          skippedLineIds,
          line_status: "found",
          found_method: "document",
          notes: note,
          scanned_at: now,
          scanned_by: userId,
        },
      },
      tx
    );
  }
  const verified = await tx.equipment_inventory_lines.findMany({
    where: { id: { in: [...verifyIds, ...alreadyVerified.map((l) => l.id)] }, inventory_id: inv.id },
    include: LINE_INCLUDE,
    orderBy: { id: "asc" },
  });
  return ok({ lines: verified.map(toFieldLine), skippedLineIds });
}

/**
 * První zařazení do místnosti u položky bez místnosti, nalezené při inventuře (schválená výjimka
 * z pravidla „místnost jen přesunem“, obdoba Přípravy dat): zapíše `room_id` a historii se
 * zdrojem inventura, bez protokolu a notifikací. Podmíněný zápis — opakování nic nezdvojí.
 */
export async function fieldAssignRoom(
  tx: Db,
  inv: FieldInventory,
  userId: number,
  lineId: number
): Promise<FieldActionResult> {
  const line = await lineInInventory(tx, inv.id, lineId);
  if (!line) return LINE_NOT_FOUND();
  if (line.equipment_items.room_id != null) {
    // Opakování po ztracené odpovědi: položka už má právě zjištěnou místnost zapsanou inventurou → úspěch.
    if (line.found_room_id != null && line.equipment_items.room_id === line.found_room_id) {
      const assigned = await tx.equipment_location_history.findFirst({
        where: { equipment_id: line.equipment_id, to_room_id: line.found_room_id, source: TRANSFER_SOURCE_INVENTORY },
        select: { id: true },
      });
      if (assigned) return ok({ line: toFieldLine(line) });
    }
    return fail(409, "Položka už místnost má — změnit ji lze jen přesunem.");
  }
  const roomId = line.found_room_id;
  if (roomId == null) return fail(409, "Položka zatím nebyla nalezena v žádné místnosti.");

  const res = await tx.equipment_items.updateMany({
    where: {
      id: line.equipment_id,
      room_id: null,
      OR: [{ status: null }, { status: { not: EQUIPMENT_ITEM_STATUS.VYRAZENO } }],
    },
    data: { room_id: roomId },
  });
  if (res.count !== 1) return fail(409, "Položka už místnost má — změnit ji lze jen přesunem.");

  const history = await tx.equipment_location_history.create({
    data: {
      equipment_id: line.equipment_id,
      from_room_id: null,
      to_room_id: roomId,
      transferred_by: userId,
      source: TRANSFER_SOURCE_INVENTORY,
      notes: "Zapsáno při inventuře",
    },
  });
  await logEquipmentAudit(
    {
      userId,
      action: "inventory_assign_room",
      tableName: "equipment_inventory_lines",
      recordId: line.id,
      oldValues: { equipmentId: line.equipment_id, room_id: null },
      detail: { inventoryId: inv.id, equipmentId: line.equipment_id, room_id: roomId, historyId: history.id },
    },
    tx
  );
  const updated = (await lineInInventory(tx, inv.id, line.id))!;
  return ok({ line: toFieldLine(updated) });
}
