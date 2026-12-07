/**
 * Odevzdání, vrácení a schválení inventury skupiny — zápisy do DB pro
 * `POST /api/equipment/inventories/[id]/review`. Každá funkce běží uvnitř `prisma.$transaction`
 * a dostává klienta transakce a inventuru zamčenou přes `lockReviewInventory` (první příkaz
 * transakce), takže se akce nad jednou inventurou (i terénní skeny) seřadí.
 * Přechody stavů rozhoduje čistá `inventoryTransition`, překážky odevzdání `submitBlockers`.
 * Po schválení se `snapshot` řádků už nikdy nepřepisuje (soupis se čte jen z něj).
 */

import { Prisma } from "@prisma/client";
import type { PrismaTransactionClient } from "@/lib/db";
import { logEquipmentAudit } from "@/lib/equipment/audit";
import { summarizeInventoryLines } from "@/lib/equipment/inventory-rules";
import { buildLineSnapshot } from "@/lib/equipment/inventory-snapshot";
import { inventoryTransition, submitBlockers } from "@/lib/equipment/inventory-workflow";

type Db = PrismaTransactionClient;

/** Výsledek akce: HTTP stav + tělo odpovědi (chyby česky, s `field` u neplatného vstupu). */
export type ReviewActionResult = { status: number; body: Record<string, unknown> };

/** Inventura přečtená pod zámkem řádku. */
export type ReviewInventory = {
  id: number;
  status: string;
  method: string;
  campaignId: number | null;
  assignedUserId: number | null;
  categoryId: number | null;
};

/** Kdo akci provádí: `isManager` = správa evidence, `canWrite` = smí zapisovat do skupiny. */
export type ReviewActor = { userId: number; isManager: boolean; canWrite: boolean };

export type ProposedAction = "dispose" | "move";

const ok = (body: Record<string, unknown>): ReviewActionResult => ({ status: 200, body });
const fail = (status: number, error: string, field?: string): ReviewActionResult => ({
  status,
  body: field ? { error, field } : { error },
});

const NOTIFICATION_TYPE = "equipment_inventory";

const STATUS_BLOCKED: Record<string, string> = {
  submitted: "Inventura je odevzdaná",
  approved: "Inventura je schválená",
};

const personName = (u: { first_name: string; last_name: string } | null | undefined) =>
  u ? `${u.first_name} ${u.last_name}`.trim() || null : null;

/** Zamkne řádek inventury (`FOR UPDATE`). Musí být prvním příkazem transakce. */
export async function lockReviewInventory(tx: Db, inventoryId: number): Promise<ReviewInventory | null> {
  const rows = await tx.$queryRaw<
    {
      id: number;
      status: string;
      method: string;
      campaign_id: number | null;
      assigned_user_id: number | null;
      scope_id: number | null;
    }[]
  >`SELECT id, status, method, campaign_id, assigned_user_id, scope_id
    FROM equipment_inventories WHERE id = ${inventoryId} FOR UPDATE`;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    method: row.method,
    campaignId: row.campaign_id,
    assignedUserId: row.assigned_user_id,
    categoryId: row.scope_id,
  };
}

async function categoryName(tx: Db, categoryId: number | null): Promise<string> {
  if (categoryId == null) return "";
  const category = await tx.equipment_categories.findUnique({ where: { id: categoryId }, select: { name: true } });
  return category?.name ?? "";
}

/**
 * Vysvětlení rozdílu u řádku (a návrh vyřazení / přesunu). Jen u probíhající inventury.
 * `proposedAction`: `null` návrh smaže, `undefined` ho ponechá.
 */
export async function reviewExplain(
  tx: Db,
  inv: ReviewInventory,
  actor: ReviewActor,
  lineId: number,
  explanation: string,
  proposedAction: ProposedAction | null | undefined
): Promise<ReviewActionResult> {
  if (inv.status !== "in_progress") {
    return fail(409, STATUS_BLOCKED[inv.status] ?? "Inventura neprobíhá");
  }
  if (!actor.canWrite) return fail(403, "Nemáte oprávnění");
  const line = await tx.equipment_inventory_lines.findFirst({
    where: { id: lineId, inventory_id: inv.id },
    select: { id: true, explanation: true, proposed_action: true },
  });
  if (!line) return fail(404, "Řádek inventury nenalezen", "lineId");

  const nextAction = proposedAction === undefined ? line.proposed_action : proposedAction;
  await tx.equipment_inventory_lines.update({
    where: { id: lineId },
    data: { explanation, proposed_action: nextAction },
  });
  await logEquipmentAudit(
    {
      userId: actor.userId,
      action: "inventory_explain",
      tableName: "equipment_inventory_lines",
      recordId: lineId,
      oldValues: { explanation: line.explanation, proposed_action: line.proposed_action },
      detail: { inventoryId: inv.id, explanation, proposed_action: nextAction },
    },
    tx
  );
  return ok({ line: { id: lineId, explanation, proposedAction: nextAction } });
}

/**
 * Odevzdání ke schválení: bez překážek (`submitBlockers`), zavře otevřenou místnost
 * a upozorní vedoucího inventarizace.
 */
export async function reviewSubmit(tx: Db, inv: ReviewInventory, actor: ReviewActor): Promise<ReviewActionResult> {
  const transition = inventoryTransition(inv.status, "submit", actor);
  if (!transition.ok) return fail(transition.httpStatus, transition.error);

  const lines = await tx.equipment_inventory_lines.findMany({
    where: { inventory_id: inv.id },
    select: { line_status: true, explanation: true, found_method: true },
  });
  const blockers = submitBlockers(lines, inv.method === "document" ? "document" : "scan");
  if (blockers.length > 0) {
    return { status: 400, body: { error: "Inventuru nelze odevzdat.", blockers } };
  }

  const before = await tx.equipment_inventories.findUnique({
    where: { id: inv.id },
    select: { submitted_at: true, submitted_by: true },
  });
  const now = new Date();
  await tx.equipment_inventories.update({
    where: { id: inv.id },
    data: { status: transition.status, submitted_at: now, submitted_by: actor.userId, updated_at: now },
  });

  const openSessions = await tx.equipment_inventory_room_sessions.findMany({
    where: { inventory_id: inv.id, closed_at: null },
    select: { id: true },
  });
  const closedSessionIds = openSessions.map((s) => s.id);
  if (closedSessionIds.length > 0) {
    await tx.equipment_inventory_room_sessions.updateMany({
      where: { id: { in: closedSessionIds } },
      data: { closed_at: now },
    });
  }

  const campaign =
    inv.campaignId != null
      ? await tx.equipment_inventory_campaigns.findUnique({
          where: { id: inv.campaignId },
          select: { id: true, manager_user_id: true },
        })
      : null;
  let notifiedUserId: number | null = null;
  if (campaign && campaign.manager_user_id !== actor.userId) {
    const name = await categoryName(tx, inv.categoryId);
    await tx.notifications.create({
      data: {
        user_id: campaign.manager_user_id,
        title: "Inventura odevzdána ke schválení",
        message: `Inventura skupiny „${name}“ je odevzdaná a čeká na schválení.`,
        type: NOTIFICATION_TYPE,
        link: `/equipment/inventarizace/${campaign.id}`,
      },
    });
    notifiedUserId = campaign.manager_user_id;
  }

  await logEquipmentAudit(
    {
      userId: actor.userId,
      action: "inventory_submit",
      tableName: "equipment_inventories",
      recordId: inv.id,
      oldValues: {
        status: inv.status,
        submitted_at: before?.submitted_at ?? null,
        submitted_by: before?.submitted_by ?? null,
      },
      detail: {
        status: transition.status,
        submitted_at: now,
        submitted_by: actor.userId,
        closedSessionIds,
        notifiedUserId,
      },
    },
    tx
  );
  return ok({ status: transition.status, submittedAt: now });
}

/** Vrácení k doplnění (správa evidence): zpět do `in_progress` s poznámkou, upozorní zodpovědného. */
export async function reviewReturn(
  tx: Db,
  inv: ReviewInventory,
  actor: ReviewActor,
  note: string
): Promise<ReviewActionResult> {
  const transition = inventoryTransition(inv.status, "return", actor);
  if (!transition.ok) return fail(transition.httpStatus, transition.error);

  const before = await tx.equipment_inventories.findUnique({
    where: { id: inv.id },
    select: { submitted_at: true, submitted_by: true, returned_note: true },
  });
  const now = new Date();
  await tx.equipment_inventories.update({
    where: { id: inv.id },
    data: { status: transition.status, returned_note: note, submitted_at: null, submitted_by: null, updated_at: now },
  });

  let notifiedUserId: number | null = null;
  if (inv.assignedUserId != null && inv.assignedUserId !== actor.userId) {
    const name = await categoryName(tx, inv.categoryId);
    await tx.notifications.create({
      data: {
        user_id: inv.assignedUserId,
        title: "Inventura vrácena k doplnění",
        message: `Inventura skupiny „${name}“ byla vrácena k doplnění: ${note}`,
        type: NOTIFICATION_TYPE,
        link: `/equipment/inventura/${inv.id}`,
      },
    });
    notifiedUserId = inv.assignedUserId;
  }

  await logEquipmentAudit(
    {
      userId: actor.userId,
      action: "inventory_return",
      tableName: "equipment_inventories",
      recordId: inv.id,
      oldValues: {
        status: inv.status,
        returned_note: before?.returned_note ?? null,
        submitted_at: before?.submitted_at ?? null,
        submitted_by: before?.submitted_by ?? null,
      },
      detail: {
        status: transition.status,
        returned_note: note,
        submitted_at: null,
        submitted_by: null,
        notifiedUserId,
      },
    },
    tx
  );
  return ok({ status: transition.status });
}

const APPROVE_LINE_SELECT = {
  id: true,
  line_status: true,
  expected_qty: true,
  counted_qty: true,
  found_method: true,
  scanned_at: true,
  explanation: true,
  proposed_action: true,
  snapshot: true,
  equipment_items: {
    select: { name: true, asset_tag: true, serial_number: true, purchase_price: true, quantity: true },
  },
  expected_room: { select: { name: true } },
  found_room: { select: { name: true } },
  users_scanned: { select: { first_name: true, last_name: true } },
} satisfies Prisma.equipment_inventory_linesSelect;

/**
 * Schválení (správa evidence): každý řádek dostane snímek z hodnot v okamžiku schválení
 * (`buildLineSnapshot`), inventura přejde do `approved`. Řádek, který snímek už má, se nepřepisuje.
 */
export async function reviewApprove(tx: Db, inv: ReviewInventory, actor: ReviewActor): Promise<ReviewActionResult> {
  const transition = inventoryTransition(inv.status, "approve", actor);
  if (!transition.ok) return fail(transition.httpStatus, transition.error);

  const name = await categoryName(tx, inv.categoryId);
  const lines = await tx.equipment_inventory_lines.findMany({
    where: { inventory_id: inv.id },
    select: APPROVE_LINE_SELECT,
    orderBy: { id: "asc" },
  });

  let written = 0;
  for (const line of lines) {
    if (line.snapshot != null) continue;
    const snapshot = buildLineSnapshot({
      line,
      item: line.equipment_items,
      expectedRoomName: line.expected_room?.name ?? null,
      foundRoomName: line.found_room?.name ?? null,
      foundByName: personName(line.users_scanned),
      categoryName: name,
    });
    await tx.equipment_inventory_lines.update({ where: { id: line.id }, data: { snapshot } });
    written++;
  }

  const before = await tx.equipment_inventories.findUnique({
    where: { id: inv.id },
    select: { approved_at: true, approved_by: true },
  });
  const now = new Date();
  await tx.equipment_inventories.update({
    where: { id: inv.id },
    data: { status: transition.status, approved_at: now, approved_by: actor.userId, updated_at: now },
  });

  const summary = summarizeInventoryLines(lines);
  await logEquipmentAudit(
    {
      userId: actor.userId,
      action: "inventory_approve",
      tableName: "equipment_inventories",
      recordId: inv.id,
      oldValues: {
        status: inv.status,
        approved_at: before?.approved_at ?? null,
        approved_by: before?.approved_by ?? null,
      },
      detail: {
        status: transition.status,
        approved_at: now,
        approved_by: actor.userId,
        lines: lines.length,
        snapshotsWritten: written,
        summary,
      },
    },
    tx
  );
  return ok({ status: transition.status, approvedAt: now, lines: lines.length, summary });
}
