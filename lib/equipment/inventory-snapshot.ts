/**
 * Snímek řádku inventury při schválení — podklad inventurního soupisu. Čistá funkce bez DB.
 * Po schválení se soupis čte jen ze snímku: pozdější přesun, nová cena nebo přejmenování
 * položky ho nezmění.
 */

export type InventoryLineSnapshot = {
  assetTag: string | null;
  name: string;
  serialNumber: string | null;
  categoryName: string;
  expectedRoom: string | null;
  foundRoom: string | null;
  expectedQty: number;
  countedQty: number | null;
  /** Cena za kus bez DPH jako text (Decimal na 2 místa), bez ceny null. */
  unitPrice: string | null;
  status: "found" | "unexpected" | "extra" | "missing";
  foundMethod: "scan" | "manual" | "document" | null;
  foundBy: string | null;
  foundAt: string | null;
  explanation: string | null;
  proposedAction: "dispose" | "move" | null;
  /**
   * Poznámka řádku (u inventury dokladem číslo dokladu). Snímky schválené před zavedením pole
   * ho nemají — čtenář chybějící hodnotu bere jako null.
   */
  note: string | null;
};

export const SNAPSHOT_LINE_STATUSES = ["found", "unexpected", "extra", "missing"] as const;
export const SNAPSHOT_FOUND_METHODS = ["scan", "manual", "document"] as const;
export const SNAPSHOT_PROPOSED_ACTIONS = ["dispose", "move"] as const;
const LINE_STATUSES = SNAPSHOT_LINE_STATUSES;
const FOUND_METHODS = SNAPSHOT_FOUND_METHODS;
const PROPOSED_ACTIONS = SNAPSHOT_PROPOSED_ACTIONS;

function oneOf<T extends string>(allowed: readonly T[], value: string | null): T | null {
  return value != null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

export function buildLineSnapshot(src: {
  line: {
    line_status: string;
    expected_qty: number | null;
    counted_qty: number | null;
    found_method: string | null;
    scanned_at: Date | null;
    explanation: string | null;
    proposed_action: string | null;
    notes: string | null;
  };
  item: {
    name: string;
    asset_tag: string | null;
    serial_number: string | null;
    purchase_price: { toFixed(n: number): string } | null;
    quantity: number;
  };
  expectedRoomName: string | null;
  foundRoomName: string | null;
  foundByName: string | null;
  categoryName: string;
}): InventoryLineSnapshot {
  const { line, item } = src;
  return {
    assetTag: item.asset_tag,
    name: item.name,
    serialNumber: item.serial_number,
    categoryName: src.categoryName,
    expectedRoom: src.expectedRoomName,
    foundRoom: src.foundRoomName,
    expectedQty: line.expected_qty ?? item.quantity,
    countedQty: line.counted_qty,
    unitPrice: item.purchase_price != null ? item.purchase_price.toFixed(2) : null,
    // Neznámý stav (nemá v inventuře v2 nastat) se v soupisu ukáže jako manko, ne jako nález.
    status: oneOf(LINE_STATUSES, line.line_status) ?? "missing",
    foundMethod: oneOf(FOUND_METHODS, line.found_method),
    foundBy: src.foundByName,
    foundAt: line.scanned_at ? line.scanned_at.toISOString() : null,
    explanation: line.explanation,
    proposedAction: oneOf(PROPOSED_ACTIONS, line.proposed_action),
    note: line.notes ?? null,
  };
}
