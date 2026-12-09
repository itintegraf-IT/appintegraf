import { describe, expect, it } from "vitest";
import { buildLineSnapshot, type InventoryLineSnapshot } from "@/lib/equipment/inventory-snapshot";
import {
  buildInventoryReport,
  inventoryReportFileName,
  parseStoredSnapshot,
  type InventoryReportModel,
} from "./model";

const header: InventoryReportModel["header"] = {
  entity: "Integraf, s.r.o.",
  campaignName: "Inventarizace 2026",
  asOfDate: "2026-12-31",
  categoryName: "Kancelářská technika",
  startedAt: "2026-12-01T08:00:00.000Z",
  endedAt: null,
  method: "Fyzicky — skenem štítků",
  responsibleName: "Jan Zodpovědný",
  managerName: "Eva Správcová",
};

const row = (over: Partial<InventoryLineSnapshot> = {}): InventoryLineSnapshot => ({
  assetTag: "100001",
  name: "Notebook",
  serialNumber: null,
  categoryName: "Kancelářská technika",
  expectedRoom: "Kancelář A",
  foundRoom: "Kancelář A",
  expectedQty: 1,
  countedQty: null,
  unitPrice: "1000.00",
  status: "found",
  foundMethod: "scan",
  foundBy: "Jan Zodpovědný",
  foundAt: "2026-12-05T09:30:00.000Z",
  explanation: null,
  proposedAction: null,
  note: null,
  ...over,
});

const build = (rows: InventoryLineSnapshot[], kind: "soupis" | "rozdily" = "soupis") =>
  buildInventoryReport({ kind, preview: false, header, rows });

describe("buildInventoryReport — součty", () => {
  it("2 ks × 1000.00 + chybějící 500.00 → ocenění 2000.00, rozdíl -500.00", () => {
    const m = build([
      row({ assetTag: "100001", expectedQty: 2, countedQty: 2 }),
      row({ assetTag: "100002", unitPrice: "500.00", status: "missing", foundRoom: null, foundMethod: null, foundBy: null, foundAt: null }),
    ]);
    expect(m.totals).toEqual({ count: 2, valueTotal: "2000.00", withoutPrice: 0, differenceValue: "-500.00" });
  });

  it("součty v haléřích bez chyb plovoucí čárky (0.10 + 0.20)", () => {
    const m = build([row({ assetTag: "1", unitPrice: "0.10" }), row({ assetTag: "2", unitPrice: "0.20" })]);
    expect(m.totals.valueTotal).toBe("0.30");
    expect(m.totals.differenceValue).toBe("0.00");
  });

  it("withoutPrice počítá řádky bez ceny; ty nemají ocenění ani rozdíl", () => {
    const m = build([
      row({ assetTag: "1" }),
      row({ assetTag: "2", unitPrice: null }),
      row({ assetTag: "3", unitPrice: null, status: "missing", foundRoom: null }),
    ]);
    expect(m.totals.withoutPrice).toBe(2);
    expect(m.totals.count).toBe(3);
    expect(m.totals.valueTotal).toBe("1000.00");
    expect(m.totals.differenceValue).toBe("0.00");
    const noPrice = m.rows.find((r) => r.assetTag === "2")!;
    expect(noPrice.value).toBeNull();
    expect(noPrice.differenceValue).toBeNull();
  });

  it("počítaná položka: ocenění z zjištěného počtu, rozdíl z (zjištěno − evidováno)", () => {
    const m = build([row({ unitPrice: "20.00", expectedQty: 5, countedQty: 3, status: "found" })]);
    expect(m.rows[0]).toMatchObject({ foundQty: 3, bookedQty: 5, value: "60.00", differenceValue: "-40.00" });
  });

  it("počet 0 u počítané položky = chybí", () => {
    const m = build([row({ unitPrice: "20.00", expectedQty: 5, countedQty: 0, status: "found" })]);
    expect(m.rows[0]).toMatchObject({ reportStatus: "missing", statusLabel: "Chybí", foundQty: 0, value: "0.00" });
    expect(m.totals.differenceValue).toBe("-100.00");
    expect(build([row({ expectedQty: 5, countedQty: 0, status: "found" })], "rozdily").rows).toHaveLength(1);
  });

  it("navíc: evidováno v inventuře 0, rozdíl kladný o cenu zjištěného množství", () => {
    const m = build([row({ status: "extra", unitPrice: "300.00", expectedQty: 1 })]);
    expect(m.rows[0]).toMatchObject({ bookedQty: 0, foundQty: 1, value: "300.00", differenceValue: "300.00", statusLabel: "Navíc" });
  });

  it("nalezeno jinde má rozdíl ocenění 0", () => {
    const m = build([row({ status: "unexpected", foundRoom: "Sklad B" })]);
    expect(m.rows[0]).toMatchObject({ statusLabel: "Nalezeno jinde", differenceValue: "0.00", value: "1000.00" });
  });
});

describe("buildInventoryReport — druh a popisky", () => {
  const rows = [
    row({ assetTag: "1", status: "found" }),
    row({ assetTag: "2", status: "missing", foundRoom: null, explanation: "Vyhozeno", proposedAction: "dispose" }),
    row({ assetTag: "3", status: "unexpected", foundRoom: "Sklad B", proposedAction: "move" }),
    row({ assetTag: "4", status: "extra" }),
    row({ assetTag: "5", status: "found", expectedQty: 5, countedQty: 4 }),
    row({ assetTag: "6", status: "found", expectedQty: 5, countedQty: 5 }),
    row({ assetTag: "7", status: "found", foundMethod: "document", note: "FP-1" }),
  ];

  it("soupis obsahuje všechny řádky", () => {
    expect(build(rows).rows.map((r) => r.assetTag)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  });

  it("rozdily obsahuje jen missing/unexpected/extra a jiný počet; součty jen z nich", () => {
    const m = build(rows, "rozdily");
    expect(m.rows.map((r) => r.assetTag)).toEqual(["2", "3", "4", "5"]);
    expect(m.totals.count).toBe(4);
    // -1000 (chybí) + 0 (jinde) + 1000 (navíc) − 1000 (o kus méně)
    expect(m.totals.differenceValue).toBe("-1000.00");
  });

  it("popisky stavů česky, nikdy interní kódy", () => {
    const labels = build(rows).rows.map((r) => r.statusLabel);
    expect(labels).toEqual(["Nalezeno", "Chybí", "Nalezeno jinde", "Navíc", "Nalezeno", "Nalezeno", "Ověřeno dokladem"]);
  });

  it("navržené opatření česky", () => {
    const m = build(rows, "rozdily");
    expect(m.rows.map((r) => r.actionLabel)).toEqual([
      "Návrh: vyřadit",
      "Návrh: přesunout do zjištěné místnosti",
      null,
      null,
    ]);
  });

  it("řazení: místnost (bez místnosti na konci), pak inventární číslo číselně", () => {
    const m = build([
      row({ assetTag: "100010", expectedRoom: "Sklad" }),
      row({ assetTag: "100002", expectedRoom: null, foundRoom: null }),
      row({ assetTag: "100009", expectedRoom: "Sklad" }),
      row({ assetTag: "99", expectedRoom: "Archiv" }),
    ]);
    expect(m.rows.map((r) => r.assetTag)).toEqual(["99", "100009", "100010", "100002"]);
  });

  it("souhrn inventarizace řadí nejdřív podle skupiny a nese zodpovědného u řádku", () => {
    const m = buildInventoryReport({
      kind: "soupis",
      preview: true,
      summary: true,
      header: { ...header, categoryName: null, responsibleName: "podle skupin" },
      rows: [
        { ...row({ assetTag: "1", categoryName: "Stroje" }), responsibleName: "Petr Strojník" },
        { ...row({ assetTag: "2", categoryName: "Kancelářská technika" }), responsibleName: "Jan Zodpovědný" },
      ],
    });
    expect(m.summary).toBe(true);
    expect(m.preview).toBe(true);
    expect(m.rows.map((r) => [r.categoryName, r.responsibleName])).toEqual([
      ["Kancelářská technika", "Jan Zodpovědný"],
      ["Stroje", "Petr Strojník"],
    ]);
  });
});

describe("parseStoredSnapshot", () => {
  it("starý snímek bez note → note null", () => {
    const old: Partial<InventoryLineSnapshot> = row();
    delete old.note;
    expect(parseStoredSnapshot(old)).toEqual({ ...row(), note: null });
  });

  it("není objekt → null", () => {
    expect(parseStoredSnapshot(null)).toBeNull();
    expect(parseStoredSnapshot("x")).toBeNull();
    expect(parseStoredSnapshot([1])).toBeNull();
  });

  it("snímek ze schválení (buildLineSnapshot) po uložení do JSON projde ověřením", () => {
    const built = buildLineSnapshot({
      line: {
        line_status: "missing",
        expected_qty: null,
        counted_qty: null,
        found_method: null,
        scanned_at: null,
        explanation: "Rozbitá",
        proposed_action: null,
        notes: null,
      },
      item: { name: "Židle", asset_tag: null, serial_number: null, purchase_price: null, quantity: 1 },
      expectedRoomName: null,
      foundRoomName: null,
      foundByName: null,
      categoryName: "Kancelářská technika",
    });
    expect(parseStoredSnapshot(JSON.parse(JSON.stringify(built)))).toEqual(built);
  });

  it("platný snímek se vrátí beze změny", () => {
    const full = row({ note: "Faktura 2026/15", countedQty: 3, expectedQty: 5, status: "unexpected", proposedAction: "move" });
    expect(parseStoredSnapshot(full)).toEqual(full);
  });

  it("chybějící nebo neplatná povinná pole → null (soupis nesmí tiskout nesmysl)", () => {
    const broken: unknown[] = [
      {},
      { ...row(), name: undefined },
      { ...row(), name: 5 },
      { ...row(), status: "lost" },
      { ...row(), status: undefined },
      { ...row(), expectedQty: "1" },
      { ...row(), expectedQty: Number.NaN },
      { ...row(), countedQty: "3" },
      { ...row(), foundMethod: "radar" },
      { ...row(), proposedAction: "sell" },
      { ...row(), unitPrice: 1000 },
      { ...row(), categoryName: null },
      { ...row(), assetTag: undefined },
      { ...row(), note: 42 },
    ];
    for (const value of broken) expect(parseStoredSnapshot(value)).toBeNull();
  });
});

describe("inventoryReportFileName", () => {
  it("bez diakritiky a mezer", () => {
    expect(inventoryReportFileName("soupis", "Inventarizace 2026", "Kancelářská technika", false, "pdf")).toBe(
      "Inventurni-soupis-Inventarizace-2026-Kancelarska-technika.pdf"
    );
    expect(inventoryReportFileName("rozdily", "Roční / Ž", null, false, "xlsx")).toBe("Protokol-rozdilu-Rocni-Z.xlsx");
  });

  it("náhled má příponu -nahled; jen ASCII", () => {
    const name = inventoryReportFileName("soupis", "Řízení „úklid“ 2026", "Nářadí", true, "pdf");
    expect(name).toBe("Inventurni-soupis-Rizeni-uklid-2026-Naradi-nahled.pdf");
    expect(/^[\x20-\x7e]+$/.test(name)).toBe(true);
  });

  it("dlouhý název se zkrátí", () => {
    const name = inventoryReportFileName("soupis", "A".repeat(300), "B".repeat(300), false, "pdf");
    expect(name.length).toBeLessThanOrEqual(160);
  });
});
