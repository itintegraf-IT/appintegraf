import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  normalizeAssetTagKey,
  parseGenPriceSheet,
  parsePriceCell,
  parsePurchaseDateCell,
  planPriceImport,
  type PriceRow,
} from "@/lib/equipment/price-import";

/** Syntetický sešit (žádná skutečná data). */
function workbook(rows: unknown[][], sheetName = "Majetek"): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const row = (assetTag: string, price: string, purchaseDate: string | null = null, rowNumber = 2): PriceRow => ({
  assetTag,
  price,
  purchaseDate,
  rowNumber,
});

const item = (
  id: number,
  asset_tag: string | null,
  purchase_price: string | null = null,
  purchase_date: string | null = null
) => ({ id, asset_tag, purchase_price, purchase_date });

describe("parsePriceCell", () => {
  it("převede české zápisy na tečkový formát se dvěma desetinnými místy", () => {
    expect(parsePriceCell("1 250,50")).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell("1 250,50 Kč")).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell("1 250,5 Kč")).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell("12 000")).toEqual({ ok: true, value: "12000.00" });
    expect(parsePriceCell("1.250,50")).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell("1250.5")).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell("3 400 CZK")).toEqual({ ok: true, value: "3400.00" });
  });

  it("přijme číselnou buňku a zaokrouhlí šum plovoucí čárky", () => {
    expect(parsePriceCell(1250.5)).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell(1250.4999999999)).toEqual({ ok: true, value: "1250.50" });
    expect(parsePriceCell(99)).toEqual({ ok: true, value: "99.00" });
  });

  it("nula je povolená", () => {
    expect(parsePriceCell(0)).toEqual({ ok: true, value: "0.00" });
    expect(parsePriceCell("0,00")).toEqual({ ok: true, value: "0.00" });
  });

  it("odmítne zápornou, nečíselnou, prázdnou a příliš velkou cenu", () => {
    expect(parsePriceCell(-1).ok).toBe(false);
    expect(parsePriceCell("-1 250,50").ok).toBe(false);
    expect(parsePriceCell("−1 250").ok).toBe(false);
    expect(parsePriceCell("abc").ok).toBe(false);
    expect(parsePriceCell("12,3,4").ok).toBe(false);
    expect(parsePriceCell("").ok).toBe(false);
    expect(parsePriceCell(null).ok).toBe(false);
    expect(parsePriceCell(100000000).ok).toBe(false);
    expect(parsePriceCell("100 000 000,00").ok).toBe(false);
    expect(parsePriceCell(99999999.99)).toEqual({ ok: true, value: "99999999.99" });
    expect(parsePriceCell("1,505").ok).toBe(false);
    expect(parsePriceCell(Number.NaN).ok).toBe(false);
  });
});

describe("parsePurchaseDateCell", () => {
  it("převede sériové číslo Excelu, Date i český zápis na ISO datum", () => {
    // 45658 = 1. 1. 2025 v systému 1900
    expect(parsePurchaseDateCell(45658)).toEqual({ ok: true, value: "2025-01-01" });
    expect(parsePurchaseDateCell(new Date(2024, 2, 15))).toEqual({ ok: true, value: "2024-03-15" });
    expect(parsePurchaseDateCell("5. 3. 2021")).toEqual({ ok: true, value: "2021-03-05" });
    expect(parsePurchaseDateCell("5.3.2021")).toEqual({ ok: true, value: "2021-03-05" });
    expect(parsePurchaseDateCell("05.03.2021 0:00:00")).toEqual({ ok: true, value: "2021-03-05" });
    expect(parsePurchaseDateCell("2021-03-05")).toEqual({ ok: true, value: "2021-03-05" });
  });

  it("prázdné datum = null", () => {
    expect(parsePurchaseDateCell("")).toEqual({ ok: true, value: null });
    expect(parsePurchaseDateCell(null)).toEqual({ ok: true, value: null });
    expect(parsePurchaseDateCell("  ")).toEqual({ ok: true, value: null });
  });

  it("neplatné datum je chyba", () => {
    expect(parsePurchaseDateCell("31. 2. 2021").ok).toBe(false);
    expect(parsePurchaseDateCell("zítra").ok).toBe(false);
    expect(parsePurchaseDateCell(-5).ok).toBe(false);
    expect(parsePurchaseDateCell(new Date("x")).ok).toBe(false);
  });
});

describe("normalizeAssetTagKey", () => {
  it("ořízne, odstraní vnitřní mezery a sjednotí velikost písmen", () => {
    expect(normalizeAssetTagKey(" 100 123 ")).toBe("100123");
    expect(normalizeAssetTagKey("dhm -12")).toBe("DHM-12");
    expect(normalizeAssetTagKey("")).toBe("");
  });
});

describe("parseGenPriceSheet", () => {
  it("najde hlavičku i pod úvodními řádky, bez ohledu na diakritiku a velikost písmen", () => {
    const buf = workbook([
      ["Evidence drobného majetku"],
      ["Tisk: syntetický"],
      [],
      ["INVENTARNI  CISLO", "Název", "pořizovací cena", "Datum zařazení"],
      ["100001", "Stůl", "1 250,50", "5. 3. 2021"],
      [100002, "Židle", 990, 45658],
    ]);
    const res = parseGenPriceSheet(buf);
    expect(res.fileError).toBeNull();
    expect(res.errors).toEqual([]);
    expect(res.rows).toEqual([
      { assetTag: "100001", price: "1250.50", purchaseDate: "2021-03-05", rowNumber: 5 },
      { assetTag: "100002", price: "990.00", purchaseDate: "2025-01-01", rowNumber: 6 },
    ]);
    expect(res.columns).toEqual({ assetTag: "INVENTARNI  CISLO", price: "pořizovací cena", purchaseDate: "Datum zařazení" });
  });

  it("přijme kratší aliasy hlaviček (Inv. číslo, Cena) a soubor bez sloupce data", () => {
    const res = parseGenPriceSheet(workbook([["Inv. číslo", "Cena"], ["A 1", "10"]]));
    expect(res.rows).toEqual([{ assetTag: "A 1", price: "10.00", purchaseDate: null, rowNumber: 2 }]);
    expect(res.columns?.purchaseDate).toBeNull();
  });

  it("delší alias má přednost před obecným (Inventární číslo před Číslo, Pořizovací cena před Cena)", () => {
    const res = parseGenPriceSheet(
      workbook([
        ["Číslo", "Inventární číslo", "Cena", "Pořizovací cena"],
        ["1", "100001", "5", "700"],
      ])
    );
    expect(res.rows).toEqual([{ assetTag: "100001", price: "700.00", purchaseDate: null, rowNumber: 2 }]);
  });

  it("neplatná cena nebo datum jde do chyb řádků, prázdné inventární číslo se tiše přeskočí", () => {
    const res = parseGenPriceSheet(
      workbook([
        ["Inventární číslo", "Pořizovací cena", "Datum pořízení"],
        ["100001", "abc", ""],
        ["100002", "-5", ""],
        ["100003", "10", "32. 1. 2020"],
        ["", "123 456,00", ""],
        ["   ", "", ""],
        ["100004", "", ""],
        ["100005", "20", ""],
      ])
    );
    expect(res.rows).toEqual([{ assetTag: "100005", price: "20.00", purchaseDate: null, rowNumber: 8 }]);
    expect(res.errors.map((e) => [e.rowNumber, e.assetTag])).toEqual([
      [2, "100001"],
      [3, "100002"],
      [4, "100003"],
      [7, "100004"],
    ]);
    for (const e of res.errors) expect(e.error).toMatch(/^[A-ZČŘŠŽÚ]/);
  });

  it("list s rozsahem přes celé sloupce (A1:H1048576) a pár řádky se čte podle skutečných buněk", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Inventární číslo", "Pořizovací cena"],
      ["100001", "10"],
      ["100002", "20"],
    ]);
    ws["!ref"] = "A1:H1048576";
    XLSX.utils.book_append_sheet(wb, ws, "Majetek");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    expect(XLSX.read(buf, { type: "buffer" }).Sheets.Majetek["!ref"]).toBe("A1:H1048576");

    const started = Date.now();
    const res = parseGenPriceSheet(buf);
    expect(res.fileError).toBeNull();
    expect(res.rows.map((r) => [r.assetTag, r.price, r.rowNumber])).toEqual([
      ["100001", "10.00", 2],
      ["100002", "20.00", 3],
    ]);
    expect(Date.now() - started).toBeLessThan(500); // před opravou ~7 s
    // Limit testu kvůli přípravě souboru: XLSX.write s rozsahem do 1048576 řádků trvá ~2 s, při běhu
    // celého repa přes 5 s. Rychlost samotného čtení hlídá kontrola výše.
  }, 30_000);

  it("víc než 20 000 skutečných datových řádků → chyba souboru", () => {
    const rows: unknown[][] = [["Inventární číslo", "Pořizovací cena"]];
    for (let i = 0; i < 20001; i++) rows.push([String(300000 + i), 1]);
    expect(parseGenPriceSheet(workbook(rows)).fileError).toMatch(/20000/);
  });

  it("bez rozpoznaných sloupců vrátí chybu souboru", () => {
    const res = parseGenPriceSheet(workbook([["Název", "Množství"], ["Stůl", 1]]));
    expect(res.fileError).toMatch(/Inventární číslo/);
    expect(res.rows).toEqual([]);
  });

  it("nečitelný soubor vrátí chybu souboru, nevyhodí výjimku", () => {
    const res = parseGenPriceSheet(Buffer.from("tohle neni excel"));
    expect(res.fileError).toBeTruthy();
  });
});

describe("planPriceImport", () => {
  it("páruje podle inventárního čísla bez ohledu na mezery a velikost písmen", () => {
    const plan = planPriceImport(
      [row(" 100 001 ", "1250.50", "2021-03-05"), row("ab-7", "10.00")],
      [item(1, "100001"), item(2, "AB-7")]
    );
    expect(plan.matched).toEqual([
      {
        itemId: 1,
        assetTag: "100001",
        oldPrice: null,
        newPrice: "1250.50",
        oldDate: null,
        newDate: "2021-03-05",
        conflict: false,
        overThreshold: false,
        rowNumber: 2,
      },
      {
        itemId: 2,
        assetTag: "AB-7",
        oldPrice: null,
        newPrice: "10.00",
        oldDate: null,
        newDate: null,
        conflict: false,
        overThreshold: false,
        rowNumber: 2,
      },
    ]);
    expect(plan.unmatched).toEqual([]);
  });

  it("nespárované číslo jde do unmatched", () => {
    const plan = planPriceImport([row("999999", "5.00")], [item(1, "100001"), item(2, null)]);
    expect(plan.matched).toEqual([]);
    expect(plan.unmatched).toEqual(["999999"]);
  });

  it("duplicitní číslo v exportu → duplicates, nepáruje se ani jeden výskyt", () => {
    const plan = planPriceImport(
      [row("100001", "5.00", null, 2), row("100 001", "6.00", null, 3), row("100002", "7.00", null, 4)],
      [item(1, "100001"), item(2, "100002")]
    );
    expect(plan.duplicates).toEqual(["100001"]);
    expect(plan.matched.map((m) => m.itemId)).toEqual([2]);
  });

  it("conflict = položka má jinou nenulovou cenu; stejná cena a datum = beze změny", () => {
    const plan = planPriceImport(
      [
        row("100001", "1250.50"),
        row("100002", "1250.50"),
        row("100003", "500.00", "2020-01-01"),
        row("100004", "0.00"),
      ],
      [
        item(1, "100001", "1000.00"),
        item(2, "100002", "1250.5"),
        item(3, "100003", "500.00", "2020-01-01"),
        item(4, "100004", null),
      ]
    );
    expect(plan.matched.map((m) => [m.itemId, m.conflict])).toEqual([
      [1, true],
      [4, false],
    ]);
    expect(plan.unchanged).toEqual(["100002", "100003"]);
  });

  it("změna jen data u stejné ceny je běžná změna, ne konflikt; prázdné datum v exportu datum nemaže", () => {
    const plan = planPriceImport(
      [row("100001", "500.00", "2021-06-30"), row("100002", "700.00", null)],
      [item(1, "100001", "500.00", "2020-01-01"), item(2, "100002", null, "2019-01-01")]
    );
    expect(plan.matched).toEqual([
      expect.objectContaining({ itemId: 1, conflict: false, oldDate: "2020-01-01", newDate: "2021-06-30" }),
      expect.objectContaining({ itemId: 2, conflict: false, oldDate: "2019-01-01", newDate: "2019-01-01" }),
    ]);
  });

  it("overThreshold jen nad 80 000 Kč", () => {
    const plan = planPriceImport(
      [row("1", "80000.00"), row("2", "80000.01")],
      [item(1, "1"), item(2, "2")]
    );
    expect(plan.matched.map((m) => [m.itemId, m.overThreshold])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it("čísla s chybou řádku se nepárují, ani když mají jiný platný řádek", () => {
    const plan = planPriceImport([row("100001", "5.00")], [item(1, "100001")], { excludeTags: ["100 001"] });
    expect(plan.matched).toEqual([]);
    expect(plan.duplicates).toEqual(["100001"]);
  });

  it("dvě položky se stejným číslem po normalizaci se nepárují (nejednoznačné)", () => {
    const plan = planPriceImport([row("AB1", "5.00")], [item(1, "AB 1"), item(2, "ab1")]);
    expect(plan.matched).toEqual([]);
    expect(plan.ambiguous).toEqual(["AB1"]);
  });
});
