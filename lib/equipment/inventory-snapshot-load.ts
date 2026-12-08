/**
 * Načtení řádků inventury pro snímek (`buildLineSnapshot`) — jediné místo s dotazem a mapováním.
 * Používá ho schválení (zápis snímku) i soupis před schválením (snímek za běhu z aktuálních dat),
 * aby náhled a finální soupis vznikaly stejně.
 */

import type { Prisma } from "@prisma/client";
import { buildLineSnapshot, type InventoryLineSnapshot } from "@/lib/equipment/inventory-snapshot";

/** Sloupce řádku a vazby, ze kterých se skládá snímek (plus `id` a uložený `snapshot`). */
export const SNAPSHOT_LINE_SELECT = {
  id: true,
  line_status: true,
  expected_qty: true,
  counted_qty: true,
  found_method: true,
  scanned_at: true,
  explanation: true,
  proposed_action: true,
  notes: true,
  snapshot: true,
  equipment_items: {
    select: { name: true, asset_tag: true, serial_number: true, purchase_price: true, quantity: true },
  },
  expected_room: { select: { name: true } },
  found_room: { select: { name: true } },
  users_scanned: { select: { first_name: true, last_name: true } },
} satisfies Prisma.equipment_inventory_linesSelect;

export type SnapshotSourceLine = Prisma.equipment_inventory_linesGetPayload<{ select: typeof SNAPSHOT_LINE_SELECT }>;

/** „Jméno Příjmení“; bez uživatele (nebo s prázdným jménem) null. */
export const personName = (u: { first_name: string; last_name: string } | null | undefined): string | null =>
  u ? `${u.first_name} ${u.last_name}`.trim() || null : null;

/** Snímek řádku z aktuálních hodnot (řádek načtený přes `SNAPSHOT_LINE_SELECT`). */
export function snapshotFromLine(line: SnapshotSourceLine, categoryName: string): InventoryLineSnapshot {
  return buildLineSnapshot({
    line,
    item: line.equipment_items,
    expectedRoomName: line.expected_room?.name ?? null,
    foundRoomName: line.found_room?.name ?? null,
    foundByName: personName(line.users_scanned),
    categoryName,
  });
}
