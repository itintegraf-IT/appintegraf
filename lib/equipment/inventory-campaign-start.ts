import type { PrismaTransactionClient } from "@/lib/db";
import { planCampaignInventories } from "@/lib/equipment/inventory-campaign";
import { EQUIPMENT_ITEM_STATUS } from "@/lib/equipment-status";

export type StartCampaignResult =
  | { status: "not_found" }
  | { status: "not_draft"; current: string }
  | { status: "other_active"; existingId: number }
  | { status: "blocked"; blockers: { categoryId: number; name: string }[] }
  | { status: "empty" }
  | { status: "legacy_in_progress"; existingId: number }
  | { status: "started"; inventories: number; lines: number };

const INVENTORY_NAME_MAX = 200;

/**
 * Spuštění inventarizace uvnitř transakce: zamkne kampaň a skupiny, z aktuálních skupin spočítá plán
 * a každé skupině založí inventuru s řádky všech nevyřazených položek (očekávaná místnost a množství).
 * Při jakékoli překážce nic nezapíše a vrátí důvod. Audit zapisuje volající v téže transakci.
 */
export async function startCampaignInTx(
  tx: PrismaTransactionClient,
  campaignId: number,
  userId: number
): Promise<StartCampaignResult> {
  const campaigns = await tx.$queryRaw<{ id: number; name: string; status: string }[]>`
    SELECT id, name, status FROM equipment_inventory_campaigns WHERE id = ${campaignId} FOR UPDATE`;
  if (campaigns.length === 0) return { status: "not_found" };
  const campaign = campaigns[0];
  if (campaign.status !== "draft") return { status: "not_draft", current: campaign.status };

  // Zámek skupin: souběžné založení inventury skupiny (stará cesta zamyká řádek skupiny) i jiné spuštění
  // se seřadí za sebe. Čtení níže už vidí stav po zámku.
  await tx.$queryRaw`SELECT id FROM equipment_categories FOR UPDATE`;

  const otherActive = await tx.equipment_inventory_campaigns.findFirst({
    where: { status: "active", id: { not: campaignId } },
    select: { id: true },
  });
  if (otherActive) return { status: "other_active", existingId: otherActive.id };

  const categories = await tx.equipment_categories.findMany({
    select: { id: true, name: true, is_active: true, label_required: true, responsible_user_id: true },
    orderBy: { name: "asc" },
  });
  // is_active null = aktivní (stejně jako při zakládání inventury skupiny).
  const activeIds = categories.filter((c) => c.is_active !== false).map((c) => c.id);
  const items = await tx.equipment_items.findMany({
    // Vyřazení modul eviduje stavem „vyřazeno“ (stejně jako štítky, Příprava dat, přesuny); položka bez stavu
    // je nevyřazená. Datum vyřazení samo o sobě nerozhoduje (R27).
    where: {
      category_id: { in: activeIds },
      OR: [{ status: null }, { status: { not: EQUIPMENT_ITEM_STATUS.VYRAZENO } }],
    },
    select: { id: true, category_id: true, room_id: true, quantity: true },
    orderBy: { id: "asc" },
  });
  const itemsByCategory = new Map<number, typeof items>();
  for (const it of items) {
    const list = itemsByCategory.get(it.category_id);
    if (list) list.push(it);
    else itemsByCategory.set(it.category_id, [it]);
  }

  const plan = planCampaignInventories(
    categories.map((c) => ({
      id: c.id,
      name: c.name,
      isActive: c.is_active !== false,
      labelRequired: c.label_required,
      responsibleUserId: c.responsible_user_id,
      itemCount: itemsByCategory.get(c.id)?.length ?? 0,
    }))
  );
  if (plan.blockers.length > 0) return { status: "blocked", blockers: plan.blockers };
  if (plan.inventories.length === 0) return { status: "empty" };

  const legacy = await tx.equipment_inventories.findFirst({
    where: {
      status: "in_progress",
      scope_type: "category",
      scope_id: { in: plan.inventories.map((p) => p.categoryId) },
      campaign_id: null,
    },
    select: { id: true },
  });
  if (legacy) return { status: "legacy_in_progress", existingId: legacy.id };

  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  let lines = 0;
  for (const planned of plan.inventories) {
    const inventory = await tx.equipment_inventories.create({
      data: {
        name: `${campaign.name} — ${categoryName.get(planned.categoryId) ?? ""}`.slice(0, INVENTORY_NAME_MAX),
        status: "in_progress",
        scope_type: "category",
        scope_id: planned.categoryId,
        campaign_id: campaignId,
        assigned_user_id: planned.assignedUserId,
        method: planned.method,
        created_by: userId,
      },
    });
    const categoryItems = itemsByCategory.get(planned.categoryId) ?? [];
    await tx.equipment_inventory_lines.createMany({
      data: categoryItems.map((it) => ({
        inventory_id: inventory.id,
        equipment_id: it.id,
        expected_room_id: it.room_id,
        expected_qty: it.quantity,
        line_status: "missing",
      })),
    });
    lines += categoryItems.length;
  }

  const now = new Date();
  await tx.equipment_inventory_campaigns.update({
    where: { id: campaignId },
    data: { status: "active", started_at: now, updated_at: now },
  });
  return { status: "started", inventories: plan.inventories.length, lines };
}
