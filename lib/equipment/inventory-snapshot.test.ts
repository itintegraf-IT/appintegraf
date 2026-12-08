import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { buildLineSnapshot } from "./inventory-snapshot";

type Src = Parameters<typeof buildLineSnapshot>[0];

const baseLine: Src["line"] = {
  line_status: "found",
  expected_qty: null,
  counted_qty: null,
  found_method: "scan",
  scanned_at: new Date("2026-12-05T09:30:00.000Z"),
  explanation: null,
  proposed_action: null,
  notes: null,
};
const baseItem: Src["item"] = {
  name: "Notebook",
  asset_tag: "100001",
  serial_number: "SN-1",
  purchase_price: new Prisma.Decimal("1250.50"),
  quantity: 1,
};
const src = (over: { line?: Partial<Src["line"]>; item?: Partial<Src["item"]> } = {}): Src => ({
  line: { ...baseLine, ...over.line },
  item: { ...baseItem, ...over.item },
  expectedRoomName: "Kancelář A",
  foundRoomName: "Kancelář A",
  foundByName: "Jan Zodpovědný",
  categoryName: "Kancelářská technika",
});

describe("buildLineSnapshot", () => {
  it("zmrazí řádek se všemi poli", () => {
    expect(buildLineSnapshot(src())).toEqual({
      assetTag: "100001",
      name: "Notebook",
      serialNumber: "SN-1",
      categoryName: "Kancelářská technika",
      expectedRoom: "Kancelář A",
      foundRoom: "Kancelář A",
      expectedQty: 1,
      countedQty: null,
      unitPrice: "1250.50",
      status: "found",
      foundMethod: "scan",
      foundBy: "Jan Zodpovědný",
      foundAt: "2026-12-05T09:30:00.000Z",
      explanation: null,
      proposedAction: null,
      note: null,
    });
  });

  it("poznámka řádku (číslo dokladu u inventury dokladem) → note", () => {
    const s = buildLineSnapshot(src({ line: { found_method: "document", notes: "FP-2026-0042" } }));
    expect(s.note).toBe("FP-2026-0042");
    expect(s.foundMethod).toBe("document");
  });

  it("cena Decimal(\"1250.50\") → \"1250.50\", bez ceny → null", () => {
    expect(buildLineSnapshot(src()).unitPrice).toBe("1250.50");
    expect(buildLineSnapshot(src({ item: { purchase_price: new Prisma.Decimal("99") } })).unitPrice).toBe("99.00");
    expect(buildLineSnapshot(src({ item: { purchase_price: null } })).unitPrice).toBeNull();
  });

  it("kusová položka: countedQty null, expectedQty z položky", () => {
    const s = buildLineSnapshot(src());
    expect(s.countedQty).toBeNull();
    expect(s.expectedQty).toBe(1);
  });

  it("počítaná položka: expectedQty z řádku, countedQty zjištěný počet", () => {
    const s = buildLineSnapshot(src({ line: { expected_qty: 5, counted_qty: 3 }, item: { quantity: 7 } }));
    expect(s.expectedQty).toBe(5);
    expect(s.countedQty).toBe(3);
  });

  it("chybějící řádek s vysvětlením a návrhem vyřazení", () => {
    const s = buildLineSnapshot({
      ...src({
        line: {
          line_status: "missing",
          found_method: null,
          scanned_at: null,
          explanation: "Rozbité, vyhozeno",
          proposed_action: "dispose",
        },
      }),
      foundRoomName: null,
      foundByName: null,
    });
    expect(s).toMatchObject({
      status: "missing",
      foundMethod: null,
      foundAt: null,
      foundBy: null,
      foundRoom: null,
      explanation: "Rozbité, vyhozeno",
      proposedAction: "dispose",
    });
  });

  it("neznámý způsob zjištění a návrh → null, neznámý stav řádku → chybí", () => {
    const s = buildLineSnapshot(src({ line: { line_status: "completed", found_method: "x", proposed_action: "y" } }));
    expect(s.status).toBe("missing");
    expect(s.foundMethod).toBeNull();
    expect(s.proposedAction).toBeNull();
  });
});
