/**
 * Načtení dat soupisu z DB pro routy `…/report`. Oprávnění kontroluje route (access.ts);
 * tady jen data. Po schválení inventury skupiny se řádky berou jen ze snímku (`snapshot`),
 * jinak se snímek spočítá za běhu stejnou cestou jako při schválení (`snapshotFromLine`).
 */

import { prisma } from "@/lib/db";
import {
  buildInventoryReport,
  INVENTORY_METHOD_REPORT_LABELS,
  INVENTORY_REPORT_ENTITY,
  parseStoredSnapshot,
  type InventoryReportHeader,
  type InventoryReportKind,
  type InventoryReportModel,
  type InventoryReportRowInput,
} from "@/lib/equipment/inventory-report/model";
import { personName, SNAPSHOT_LINE_SELECT, snapshotFromLine, type SnapshotSourceLine } from "@/lib/equipment/inventory-snapshot-load";
import type { InventoryLineSnapshot } from "@/lib/equipment/inventory-snapshot";

const NO_NAME = "—";
export const BY_GROUPS = "podle skupin";

const methodLabel = (method: string) => INVENTORY_METHOD_REPORT_LABELS[method] ?? INVENTORY_METHOD_REPORT_LABELS.scan;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Řádek soupisu: u schválené inventury uložený snímek, jinak snímek z aktuálních dat.
 * Schválený řádek bez platného snímku (nemá nastat) se spočítá z aktuálních dat, ale `fallback`
 * soupis srazí na náhled — finální soupis smí vzniknout jen ze snímků. Do logu jen ID.
 */
function lineSnapshot(
  line: SnapshotSourceLine,
  approved: boolean,
  categoryName: string,
  inventoryId: number
): { snapshot: InventoryLineSnapshot; fallback: boolean } {
  if (!approved) return { snapshot: snapshotFromLine(line, categoryName), fallback: false };
  const stored = parseStoredSnapshot(line.snapshot);
  if (stored) return { snapshot: stored, fallback: false };
  console.error("[inventory-report] schválený řádek bez platného snímku — soupis jen jako náhled", {
    inventoryId,
    lineId: line.id,
  });
  return { snapshot: snapshotFromLine(line, categoryName), fallback: true };
}

async function userNames(ids: (number | null)[]): Promise<Map<number, string | null>> {
  const wanted = [...new Set(ids.filter((id): id is number => id != null))];
  if (wanted.length === 0) return new Map();
  const users = await prisma.users.findMany({
    where: { id: { in: wanted } },
    select: { id: true, first_name: true, last_name: true },
  });
  return new Map(users.map((u) => [u.id, personName(u)]));
}

/** Inventura skupiny pro kontrolu oprávnění (před načtením řádků). */
export async function findReportInventory(id: number) {
  return prisma.equipment_inventories.findUnique({
    where: { id },
    select: { id: true, campaign_id: true, scope_id: true },
  });
}

/** Soupis / protokol za inventuru skupiny (musí patřit do inventarizace). */
export async function loadGroupReport(
  inventoryId: number,
  kind: InventoryReportKind
): Promise<{ model: InventoryReportModel; campaignName: string; categoryName: string } | null> {
  const inv = await prisma.equipment_inventories.findUnique({
    where: { id: inventoryId },
    select: {
      status: true,
      method: true,
      scope_id: true,
      created_at: true,
      submitted_at: true,
      submitted_by: true,
      approved_at: true,
      approved_by: true,
      assigned_user: { select: { first_name: true, last_name: true } },
      campaign: {
        select: { name: true, as_of_date: true, manager: { select: { first_name: true, last_name: true } } },
      },
    },
  });
  if (!inv?.campaign) return null;

  const [category, lines, names] = await Promise.all([
    inv.scope_id != null
      ? prisma.equipment_categories.findUnique({ where: { id: inv.scope_id }, select: { name: true } })
      : null,
    prisma.equipment_inventory_lines.findMany({
      where: { inventory_id: inventoryId },
      select: SNAPSHOT_LINE_SELECT,
      orderBy: { id: "asc" },
    }),
    userNames([inv.submitted_by, inv.approved_by]),
  ]);
  const categoryName = category?.name ?? "";
  const approved = inv.status === "approved";

  const header: InventoryReportHeader = {
    entity: INVENTORY_REPORT_ENTITY,
    campaignName: inv.campaign.name,
    asOfDate: isoDate(inv.campaign.as_of_date),
    categoryName,
    startedAt: inv.created_at.toISOString(),
    endedAt: inv.submitted_at?.toISOString() ?? null,
    method: methodLabel(inv.method),
    // Kdo inventuru odevzdal (po změně zodpovědného ji převzal nový), jinak přidělený při spuštění.
    responsibleName:
      (inv.submitted_by != null ? names.get(inv.submitted_by) : null) ?? personName(inv.assigned_user) ?? NO_NAME,
    managerName: personName(inv.campaign.manager) ?? NO_NAME,
    submitted: inv.submitted_at
      ? { name: inv.submitted_by != null ? (names.get(inv.submitted_by) ?? null) : null, at: inv.submitted_at.toISOString() }
      : null,
    approved: inv.approved_at
      ? { name: inv.approved_by != null ? (names.get(inv.approved_by) ?? null) : null, at: inv.approved_at.toISOString() }
      : null,
  };

  const built = lines.map((line) => lineSnapshot(line, approved, categoryName, inventoryId));
  const model = buildInventoryReport({
    kind,
    preview: !approved || built.some((b) => b.fallback),
    header,
    rows: built.map((b) => b.snapshot),
  });
  return { model, campaignName: inv.campaign.name, categoryName };
}

/**
 * Souhrnný soupis / protokol za inventarizaci: řádky všech skupin se skupinou a zodpovědným.
 * Finální jen u uzavřené inventarizace se všemi skupinami schválenými, jinak náhled.
 */
export async function loadCampaignReport(
  campaignId: number,
  kind: InventoryReportKind
): Promise<{ model: InventoryReportModel; campaignName: string } | null> {
  const campaign = await prisma.equipment_inventory_campaigns.findUnique({
    where: { id: campaignId },
    select: {
      name: true,
      as_of_date: true,
      status: true,
      started_at: true,
      closed_at: true,
      created_at: true,
      manager: { select: { first_name: true, last_name: true } },
    },
  });
  if (!campaign) return null;

  const inventories = await prisma.equipment_inventories.findMany({
    where: { campaign_id: campaignId },
    select: {
      id: true,
      status: true,
      method: true,
      scope_id: true,
      assigned_user: { select: { first_name: true, last_name: true } },
    },
    orderBy: { id: "asc" },
  });
  const categoryIds = inventories.map((i) => i.scope_id).filter((v): v is number => v != null);
  const [categories, lines] = await Promise.all([
    prisma.equipment_categories.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } }),
    prisma.equipment_inventory_lines.findMany({
      where: { inventory_id: { in: inventories.map((i) => i.id) } },
      select: { ...SNAPSHOT_LINE_SELECT, inventory_id: true },
      orderBy: { id: "asc" },
    }),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const byInventory = new Map(
    inventories.map((i) => [
      i.id,
      {
        approved: i.status === "approved",
        categoryName: i.scope_id != null ? (categoryName.get(i.scope_id) ?? "") : "",
        responsibleName: personName(i.assigned_user),
      },
    ])
  );

  const rows: InventoryReportRowInput[] = [];
  let fallback = false;
  for (const line of lines) {
    const inv = byInventory.get(line.inventory_id);
    if (!inv) continue;
    const built = lineSnapshot(line, inv.approved, inv.categoryName, line.inventory_id);
    fallback ||= built.fallback;
    rows.push({ ...built.snapshot, responsibleName: inv.responsibleName });
  }

  const methods = new Set(inventories.map((i) => i.method));
  const allApproved = inventories.length > 0 && inventories.every((i) => i.status === "approved");
  const header: InventoryReportHeader = {
    entity: INVENTORY_REPORT_ENTITY,
    campaignName: campaign.name,
    asOfDate: isoDate(campaign.as_of_date),
    categoryName: null,
    startedAt: (campaign.started_at ?? campaign.created_at).toISOString(),
    endedAt: campaign.closed_at?.toISOString() ?? null,
    method: methods.size === 1 ? methodLabel([...methods][0]) : BY_GROUPS,
    responsibleName: BY_GROUPS,
    managerName: personName(campaign.manager) ?? NO_NAME,
    submitted: null,
    approved: null,
  };

  const model = buildInventoryReport({
    kind,
    preview: !(campaign.status === "closed" && allApproved) || fallback,
    summary: true,
    header,
    rows,
  });
  return { model, campaignName: campaign.name };
}
