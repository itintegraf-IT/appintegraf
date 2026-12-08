import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canManageRegister } from "@/lib/equipment/access";
import { defaultAsOfDate } from "@/lib/equipment/inventory-campaign-view";
import { CampaignListClient, type CampaignListItem } from "./CampaignListClient";

/** Inventarizace: seznam a založení (jen správa evidence). */
export default async function InventarizacePage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  if (!(await canManageRegister(userId))) redirect("/equipment/inventura");

  const [campaigns, statusCounts, users] = await Promise.all([
    prisma.equipment_inventory_campaigns.findMany({
      orderBy: { id: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        as_of_date: true,
        status: true,
        started_at: true,
        closed_at: true,
        manager: { select: { first_name: true, last_name: true } },
      },
    }),
    prisma.equipment_inventories.groupBy({
      by: ["campaign_id", "status"],
      where: { campaign_id: { not: null } },
      _count: { _all: true },
    }),
    // Stejný okruh jako kontrola při založení: aktivní (i nevyplněný příznak) uživatelé.
    prisma.users.findMany({
      where: { OR: [{ is_active: true }, { is_active: null }] },
      orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
      take: 500,
      select: { id: true, first_name: true, last_name: true },
    }),
  ]);

  const items: CampaignListItem[] = campaigns.map((c) => {
    let groups = 0;
    let approved = 0;
    for (const row of statusCounts) {
      if (row.campaign_id !== c.id) continue;
      groups += row._count._all;
      if (row.status === "approved") approved += row._count._all;
    }
    return {
      id: c.id,
      name: c.name,
      asOfDate: c.as_of_date.toISOString().slice(0, 10),
      status: c.status,
      managerName: `${c.manager.first_name} ${c.manager.last_name}`.trim(),
      startedAt: c.started_at?.toISOString() ?? null,
      closedAt: c.closed_at?.toISOString() ?? null,
      groups,
      approved,
    };
  });

  const now = new Date();
  return (
    <CampaignListClient
      campaigns={items}
      users={users.map((u) => ({ id: u.id, label: `${u.last_name} ${u.first_name}`.trim() }))}
      currentUserId={userId}
      defaultName={`Inventarizace ${now.getFullYear()}`}
      defaultAsOfDate={defaultAsOfDate(now)}
    />
  );
}
