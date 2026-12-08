/** Sken v terénu (inventura skupiny po místnostech) — čisté funkce bez DB. */

/**
 * Strojové kódy chyb terénního API (vedle české hlášky) — klient se rozhoduje podle nich, ne podle textu.
 * `room_qr`: při skenu položky přišel QR místnosti; `item_code`: při otevření místnosti kód položky;
 * `room_changed`: obrazovka ukazuje jinou otevřenou místnost než server (409, nic se nezapsalo).
 */
export const FIELD_ERROR_CODES = {
  roomQr: "room_qr",
  itemCode: "item_code",
  roomChanged: "room_changed",
} as const;

export type FieldScanDecision =
  | { kind: "no_room_open" }
  | { kind: "other_category"; categoryId: number }
  | { kind: "already"; lineId: number }
  | { kind: "found" | "found_elsewhere" | "found_no_room"; lineId: number; status: "found" | "unexpected"; requiresCount: boolean }
  | { kind: "extra"; status: "extra"; requiresCount: boolean };

/**
 * Počítaná položka: evidované množství řádku (při založení) nebo současné množství položky je větší než 1.
 * Jediné pravidlo pro server (požadavek počtu po skenu, akce `count`, překážka odevzdání) i obrazovku.
 */
export function isCountedLine(input: { expectedQty: number | null; itemQuantity: number }): boolean {
  return (input.expectedQty ?? 1) > 1 || input.itemQuantity > 1;
}

/**
 * Co udělat po naskenování položky v otevřené místnosti. Pořadí kontrol:
 * bez otevřené místnosti → položka jiné skupiny (nic se nezapisuje) → mimo seznam („navíc“)
 * → už zjištěný řádek → podle očekávané místnosti nalezeno / nalezeno jinde / nalezeno bez místnosti.
 * Počítaná položka (`isCountedLine`) vyžaduje zadat zjištěný počet.
 */
export function decideFieldScan(input: {
  inventoryCategoryId: number;
  openRoomId: number | null;
  item: { id: number; category_id: number; room_id: number | null; quantity: number };
  line: { id: number; line_status: string; expected_room_id: number | null; expected_qty?: number | null } | null;
}): FieldScanDecision {
  const { inventoryCategoryId, openRoomId, item, line } = input;
  if (openRoomId === null) return { kind: "no_room_open" };
  if (item.category_id !== inventoryCategoryId) return { kind: "other_category", categoryId: item.category_id };

  const requiresCount = isCountedLine({ expectedQty: line?.expected_qty ?? null, itemQuantity: item.quantity });
  if (line === null) return { kind: "extra", status: "extra", requiresCount };
  if (line.line_status !== "missing") return { kind: "already", lineId: line.id };

  if (line.expected_room_id === openRoomId) {
    return { kind: "found", lineId: line.id, status: "found", requiresCount };
  }
  if (line.expected_room_id === null) {
    return { kind: "found_no_room", lineId: line.id, status: "found", requiresCount };
  }
  return { kind: "found_elsewhere", lineId: line.id, status: "unexpected", requiresCount };
}

const MAX_COUNTED_QTY = 100000;
const COUNTED_QTY_ERROR = "Zjištěný počet musí být celé číslo od 0 do 100 000.";

/** Zjištěný počet u počítané položky: celé číslo 0–100 000 (číslo nebo číselný text). 0 = chybí. */
export function validateCountedQty(raw: unknown): { ok: true; value: number } | { ok: false; error: string } {
  let value: number;
  if (typeof raw === "number") {
    value = raw;
  } else if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    value = Number(raw.trim());
  } else {
    return { ok: false, error: COUNTED_QTY_ERROR };
  }
  if (!Number.isInteger(value) || value < 0 || value > MAX_COUNTED_QTY) {
    return { ok: false, error: COUNTED_QTY_ERROR };
  }
  return { ok: true, value: value + 0 };
}
