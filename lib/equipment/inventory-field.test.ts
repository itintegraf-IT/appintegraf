import { describe, expect, it } from "vitest";
import { decideFieldScan, isCountedLine, validateCountedQty } from "./inventory-field";

const CAT = 10;
const ROOM = 50;

type LineInput = { id: number; line_status: string; expected_room_id: number | null } | null;

function input(
  overrides: {
    openRoomId?: number | null;
    item?: Partial<{ id: number; category_id: number; room_id: number | null; quantity: number }>;
    line?: LineInput;
  } = {}
) {
  return {
    inventoryCategoryId: CAT,
    openRoomId: overrides.openRoomId === undefined ? ROOM : overrides.openRoomId,
    item: { id: 1, category_id: CAT, room_id: ROOM, quantity: 1, ...overrides.item },
    line: overrides.line === undefined ? { id: 900, line_status: "missing", expected_room_id: ROOM } : overrides.line,
  };
}

describe("decideFieldScan", () => {
  it("bez otevřené místnosti → no_room_open", () => {
    expect(decideFieldScan(input({ openRoomId: null }))).toEqual({ kind: "no_room_open" });
  });

  it("bez otevřené místnosti má přednost i před jinou skupinou", () => {
    expect(decideFieldScan(input({ openRoomId: null, item: { category_id: 99 } }))).toEqual({ kind: "no_room_open" });
  });

  it("položka jiné skupiny → other_category (nic se nezapisuje)", () => {
    expect(decideFieldScan(input({ item: { category_id: 99 }, line: null }))).toEqual({
      kind: "other_category",
      categoryId: 99,
    });
  });

  it("už nalezený řádek → already", () => {
    expect(decideFieldScan(input({ line: { id: 901, line_status: "found", expected_room_id: ROOM } }))).toEqual({
      kind: "already",
      lineId: 901,
    });
  });

  it.each(["unexpected", "extra"])("řádek ve stavu %s → already", (line_status) => {
    expect(decideFieldScan(input({ line: { id: 902, line_status, expected_room_id: 7 } }))).toEqual({
      kind: "already",
      lineId: 902,
    });
  });

  it("očekávaná místnost = otevřená → found", () => {
    expect(decideFieldScan(input())).toEqual({ kind: "found", lineId: 900, status: "found", requiresCount: false });
  });

  it("očekávaná jiná místnost → found_elsewhere + unexpected", () => {
    expect(decideFieldScan(input({ line: { id: 903, line_status: "missing", expected_room_id: 77 } }))).toEqual({
      kind: "found_elsewhere",
      lineId: 903,
      status: "unexpected",
      requiresCount: false,
    });
  });

  it("položka bez evidované místnosti → found_no_room + found", () => {
    expect(
      decideFieldScan(input({ item: { room_id: null }, line: { id: 904, line_status: "missing", expected_room_id: null } }))
    ).toEqual({ kind: "found_no_room", lineId: 904, status: "found", requiresCount: false });
  });

  it("položka skupiny mimo seznam → extra", () => {
    expect(decideFieldScan(input({ line: null }))).toEqual({ kind: "extra", status: "extra", requiresCount: false });
  });

  it("počítaná položka (quantity 3) → requiresCount true", () => {
    expect(decideFieldScan(input({ item: { quantity: 3 } }))).toMatchObject({ kind: "found", requiresCount: true });
    expect(
      decideFieldScan(input({ item: { quantity: 3 }, line: { id: 905, line_status: "missing", expected_room_id: 77 } }))
    ).toMatchObject({ kind: "found_elsewhere", requiresCount: true });
    expect(
      decideFieldScan(input({ item: { quantity: 3 }, line: { id: 906, line_status: "missing", expected_room_id: null } }))
    ).toMatchObject({ kind: "found_no_room", requiresCount: true });
    expect(decideFieldScan(input({ item: { quantity: 3 }, line: null }))).toMatchObject({
      kind: "extra",
      requiresCount: true,
    });
  });
});

describe("validateCountedQty", () => {
  it.each([
    [0, 0],
    ["5", 5],
    [" 12 ", 12],
    [100000, 100000],
    ["100000", 100000],
  ])("%j → ok %i", (raw, value) => {
    expect(validateCountedQty(raw)).toEqual({ ok: true, value });
  });

  it.each([-1, 1.5, "x", 100001, "100001", "-1", "1.5", "", "  ", null, undefined, NaN, Infinity, {}, [], true])(
    "%j → chyba",
    (raw) => {
      const res = validateCountedQty(raw);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/celé číslo/);
    }
  );
});

describe("isCountedLine", () => {
  it("kusová položka (evidováno 1, množství 1) se nepočítá", () => {
    expect(isCountedLine({ expectedQty: 1, itemQuantity: 1 })).toBe(false);
    expect(isCountedLine({ expectedQty: null, itemQuantity: 1 })).toBe(false);
  });

  it("evidované množství > 1 nebo množství položky > 1 → počítaná", () => {
    expect(isCountedLine({ expectedQty: 5, itemQuantity: 5 })).toBe(true);
    // Množství položky se po založení inventury změnilo — počítá se dál podle evidovaného i aktuálního.
    expect(isCountedLine({ expectedQty: 5, itemQuantity: 1 })).toBe(true);
    expect(isCountedLine({ expectedQty: 1, itemQuantity: 3 })).toBe(true);
    expect(isCountedLine({ expectedQty: null, itemQuantity: 3 })).toBe(true);
  });

  it("decideFieldScan chce počet podle stejného pravidla (i evidované množství řádku)", () => {
    const res = decideFieldScan({
      inventoryCategoryId: CAT,
      openRoomId: ROOM,
      item: { id: 1, category_id: CAT, room_id: ROOM, quantity: 1 },
      line: { id: 900, line_status: "missing", expected_room_id: ROOM, expected_qty: 4 },
    });
    expect(res).toMatchObject({ kind: "found", requiresCount: true });
  });
});
