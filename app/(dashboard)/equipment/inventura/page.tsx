import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  canAdministerEquipment,
  canManageRegister,
  canReadEquipment,
  getWritableCategoryIds,
} from "@/lib/equipment/access";
import { InventuraClient, type CampaignInventoryItem } from "./InventuraClient";

/** Inventury skupin z probíhající inventarizace, do kterých smí uživatel zapisovat. */
async function loadCampaignInventories(userId: number): Promise<CampaignInventoryItem[]> {
  const writable = await getWritableCategoryIds(userId);
  if (writable !== null && writable.length === 0) return [];
  const inventories = await prisma.equipment_inventories.findMany({
    where: {
      campaign_id: { not: null },
      campaign: { status: "active" },
      ...(writable === null ? {} : { scope_id: { in: writable } }),
    },
    select: { id: true, status: true, scope_id: true, campaign: { select: { name: true } } },
  });
  if (inventories.length === 0) return [];

  const ids = inventories.map((i) => i.id);
  const [counts, categories] = await Promise.all([
    prisma.equipment_inventory_lines.groupBy({
      by: ["inventory_id", "line_status"],
      where: { inventory_id: { in: ids } },
      _count: { _all: true },
    }),
    prisma.equipment_categories.findMany({
      where: { id: { in: inventories.map((i) => i.scope_id).filter((v): v is number => v != null) } },
      select: { id: true, name: true },
    }),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  return inventories
    .map((inv) => {
      // Stejné počítání jako summarizeInventoryLines: nalezeno z očekávaných (i jinde), navíc mimo seznam.
      let found = 0;
      let expected = 0;
      for (const c of counts) {
        if (c.inventory_id !== inv.id) continue;
        if (c.line_status !== "extra") expected += c._count._all;
        if (c.line_status === "found" || c.line_status === "unexpected") found += c._count._all;
      }
      return {
        id: inv.id,
        categoryName: (inv.scope_id != null ? categoryName.get(inv.scope_id) : null) ?? "Skupina",
        campaignName: inv.campaign?.name ?? "",
        status: inv.status,
        found,
        expected,
      };
    })
    .sort((a, b) => a.categoryName.localeCompare(b.categoryName, "cs"));
}

/** Inventura. Rozsahy podle role: místnost jen správa evidence, celá firma jen správce. */
export default async function InventuraPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  if (!(await canReadEquipment(userId))) redirect("/equipment");
  const activeCampaign = await prisma.equipment_inventory_campaigns.findFirst({
    where: { status: "active" },
    select: { name: true },
  });

  return (
    <InventuraClient
      canManageRegister={await canManageRegister(userId)}
      canAdminister={await canAdministerEquipment(userId)}
      campaignInventories={await loadCampaignInventories(userId)}
      activeCampaignName={activeCampaign?.name ?? null}
    />
  );
}
