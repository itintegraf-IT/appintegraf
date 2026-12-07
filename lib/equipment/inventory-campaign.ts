/** Pravidla inventarizace (kampaně nad inventurami skupin) — čisté funkce bez DB. */

export type CampaignCategory = {
  id: number;
  name: string;
  isActive: boolean;
  labelRequired: boolean;
  responsibleUserId: number | null;
  itemCount: number;
};

export type PlannedInventory = { categoryId: number; assignedUserId: number; method: "scan" | "document" };

/**
 * Z aktivních skupin s položkami naplánuje inventury skupin přidělené jejich zodpovědnému.
 * Skupina se štítky se inventarizuje skenem, bez povinného štítku (auta, budovy, software) dokladem.
 * Skupina bez zodpovědného spuštění blokuje (`blockers`) — inventuru by neměl kdo udělat.
 */
export function planCampaignInventories(cats: CampaignCategory[]): {
  inventories: PlannedInventory[];
  blockers: { categoryId: number; name: string }[];
} {
  const inventories: PlannedInventory[] = [];
  const blockers: { categoryId: number; name: string }[] = [];
  for (const cat of cats) {
    if (!cat.isActive || cat.itemCount <= 0) continue;
    if (cat.responsibleUserId == null) {
      blockers.push({ categoryId: cat.id, name: cat.name });
      continue;
    }
    inventories.push({
      categoryId: cat.id,
      assignedUserId: cat.responsibleUserId,
      method: cat.labelRequired ? "scan" : "document",
    });
  }
  return { inventories, blockers };
}

/** Inventarizaci jde uzavřít, až jsou schválené všechny inventury skupin; jinak česká hláška. */
export function campaignCloseBlocker(inventoryStatuses: string[]): string | null {
  const notApproved = inventoryStatuses.filter((s) => s !== "approved").length;
  if (notApproved === 0) return null;
  return `Inventarizaci nelze uzavřít, dokud nejsou schválené všechny inventury skupin (neschválené: ${notApproved}).`;
}
