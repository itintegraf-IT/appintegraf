import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canAdministerEquipment, canManageRegister } from "@/lib/equipment/access";
import { groupLineCounters, type CampaignLineCount } from "@/lib/equipment/inventory-campaign-view";
import { CampaignClient } from "./CampaignClient";
import type { CampaignGroup } from "./CampaignGroupRow";

const personName = (u: { first_name: string; last_name: string } | null | undefined) =>
  u ? `${u.first_name} ${u.last_name}`.trim() : null;

/** Detail inventarizace: průběh po skupinách, spuštění, schválení / vrácení, uzavření (správa evidence). */
export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const rawId = (await params).id;
  const id = /^\d+$/.test(rawId) ? parseInt(rawId, 10) : NaN;
  if (Number.isNaN(id) || id <= 0) notFound();

  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  if (!(await canManageRegister(userId))) redirect("/equipment/inventura");

  const campaign = await prisma.equipment_inventory_campaigns.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      as_of_date: true,
      status: true,
      started_at: true,
      closed_at: true,
      notes: true,
      manager: { select: { first_name: true, last_name: true } },
    },
  });
  if (!campaign) notFound();

  // Všechny inventury skupin — i po uzavření (sekce „Moje inventury“ ukazuje jen probíhající inventarizace).
  const inventories = await prisma.equipment_inventories.findMany({
    where: { campaign_id: id },
    select: {
      id: true,
      scope_id: true,
      status: true,
      method: true,
      submitted_at: true,
      submitted_by: true,
      approved_at: true,
      approved_by: true,
      returned_note: true,
      assigned_user: { select: { first_name: true, last_name: true } },
    },
  });

  const categoryIds = inventories.map((i) => i.scope_id).filter((v): v is number => v != null);
  const actorIds = [
    ...new Set(inventories.flatMap((i) => [i.submitted_by, i.approved_by]).filter((v): v is number => v != null)),
  ];
  const [categories, actors, lines, otherActive, canAdminister] = await Promise.all([
    prisma.equipment_categories.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } }),
    prisma.users.findMany({ where: { id: { in: actorIds } }, select: { id: true, first_name: true, last_name: true } }),
    prisma.equipment_inventory_lines.findMany({
      where: { inventory: { campaign_id: id } },
      select: {
        inventory_id: true,
        line_status: true,
        expected_qty: true,
        counted_qty: true,
        found_method: true,
        equipment_items: { select: { quantity: true } },
      },
    }),
    // Připravenou nejde spustit, dokud probíhá jiná — upozornit dopředu, ne až chybou.
    campaign.status === "draft"
      ? prisma.equipment_inventory_campaigns.findFirst({
          where: { status: "active", id: { not: id } },
          select: { id: true, name: true },
        })
      : Promise.resolve(null),
    canAdministerEquipment(userId),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const actorName = new Map(actors.map((u) => [u.id, personName(u)]));
  const linesByInventory = new Map<number, CampaignLineCount[]>();
  for (const { equipment_items, ...rest } of lines) {
    const l: CampaignLineCount & { inventory_id: number } = { ...rest, item_quantity: equipment_items.quantity };
    const list = linesByInventory.get(l.inventory_id);
    if (list) list.push(l);
    else linesByInventory.set(l.inventory_id, [l]);
  }

  const groups: CampaignGroup[] = inventories
    .map((inv) => ({
      id: inv.id,
      categoryName: (inv.scope_id != null ? categoryName.get(inv.scope_id) : null) ?? "Skupina",
      responsibleName: personName(inv.assigned_user),
      method: inv.method,
      status: inv.status,
      submittedAt: inv.submitted_at?.toISOString() ?? null,
      submittedByName: inv.submitted_by != null ? (actorName.get(inv.submitted_by) ?? null) : null,
      approvedAt: inv.approved_at?.toISOString() ?? null,
      approvedByName: inv.approved_by != null ? (actorName.get(inv.approved_by) ?? null) : null,
      returnedNote: inv.returned_note ?? null,
      ...groupLineCounters(linesByInventory.get(inv.id) ?? []),
    }))
    .sort((a, b) => a.categoryName.localeCompare(b.categoryName, "cs"));

  return (
    <CampaignClient
      campaign={{
        id: campaign.id,
        name: campaign.name,
        asOfDate: campaign.as_of_date.toISOString().slice(0, 10),
        status: campaign.status,
        managerName: personName(campaign.manager) ?? "",
        startedAt: campaign.started_at?.toISOString() ?? null,
        closedAt: campaign.closed_at?.toISOString() ?? null,
        notes: campaign.notes ?? null,
      }}
      groups={groups}
      otherActive={otherActive}
      canAdminister={canAdminister}
    />
  );
}
