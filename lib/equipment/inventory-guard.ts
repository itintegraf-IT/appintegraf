import { prisma } from "@/lib/db";

/**
 * Probíhající inventura nebo inventarizace ve stavu `active` (blokuje po celou dobu, i když jsou
 * inventury skupin už odevzdané — hromadná změna místností nebo evidence by rozhodila soupis).
 * Používá Příprava dat i Převzetí stavu.
 */
export async function inventoryInProgress(): Promise<boolean> {
  const [inventories, campaigns] = await Promise.all([
    prisma.equipment_inventories.count({ where: { status: "in_progress" } }),
    prisma.equipment_inventory_campaigns.count({ where: { status: "active" } }),
  ]);
  return inventories > 0 || campaigns > 0;
}
