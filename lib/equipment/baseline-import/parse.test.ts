import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { BASELINE_MAX_ROWS, parseBaselineSheet } from "@/lib/equipment/baseline-import/parse";

/** Syntetický balíček (žádná skutečná data). */
const HEADERS = [
  "Akce",
  "Zdroj",
  "Inv. číslo",
  "Název",
  "Skupina",
  "Ks",
  "Původní ks",
  "Pořizovací cena (Kč/ks bez DPH)",
  "Datum pořízení",
  "Datum zařazení",
  "Středisko",
  "Účet",
  "Kód místnosti",
  "Doklad",
  "Dodavatel",
  "Důvod",
  "Datum",
  "Poznámka",
];

type Cells = Partial<Record<(typeof HEADERS)[number], unknown>>;

function line(cells: Cells, headers = HEADERS): unknown[] {
  return headers.map((h) => (h in cells ? cells[h] : ""));
}

function workbook(sheets: { name: string; rows: unknown[][] }[]): Buffer {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function sheet(rows: Cells[], prefix: unknown[][] = []): Buffer {
  return workbook([{ name: "Převzetí", rows: [...prefix, HEADERS, ...rows.map((r) => line(r))] }]);
}

describe("parseBaselineSheet", () => {
  it("čte inventární číslo jako číslo i text s mezerami", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": 900001, Ks: 1 },
        { Akce: "doplnit", Zdroj: "t:2", "Inv. číslo": " 900002 ", Ks: 1 },
      ])
    );
    expect(res.errors).toEqual([]);
    expect(res.rows.map((r) => r.assetTag)).toEqual(["900001", "900002"]);
    expect(res.rows.map((r) => r.rowNumber)).toEqual([2, 3]);
  });

  it("čte cenu s mezerou a čárkou i jako číslo", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001", "Pořizovací cena (Kč/ks bez DPH)": "1 234,50" },
        { Akce: "doplnit", Zdroj: "t:2", "Inv. číslo": "900002", "Pořizovací cena (Kč/ks bez DPH)": 1234.5 },
      ])
    );
    expect(res.errors).toEqual([]);
    expect(res.rows.map((r) => r.unitPrice)).toEqual(["1234.50", "1234.50"]);
  });

  it("čte datum jako sériové číslo Excelu i d. m. yyyy", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001", "Datum zařazení": 45930 },
        { Akce: "doplnit", Zdroj: "t:2", "Inv. číslo": "900002", "Datum pořízení": "30. 9. 2025" },
      ])
    );
    expect(res.errors).toEqual([]);
    expect(res.rows[0].inServiceDate).toBe("2025-09-30");
    expect(res.rows[1].purchaseDate).toBe("2025-09-30");
  });

  it("přečte všechny sloupce řádku", () => {
    const res = parseBaselineSheet(
      sheet([
        {
          Akce: "zalozit",
          Zdroj: "zarazeni:D-1:1",
          Název: "Testovací židle",
          Skupina: "Nábytek",
          Ks: 2,
          "Pořizovací cena (Kč/ks bez DPH)": 999,
          "Datum pořízení": "1. 11. 2026",
          "Datum zařazení": "2. 11. 2026",
          Středisko: 1010,
          Účet: 501700,
          "Kód místnosti": 9001,
          Doklad: "D-1",
          Dodavatel: "Dodavatel s.r.o.",
          Poznámka: "nákup",
        },
      ])
    );
    expect(res.errors).toEqual([]);
    expect(res.rows[0]).toEqual({
      rowNumber: 2,
      action: "zalozit",
      source: "zarazeni:D-1:1",
      assetTag: null,
      name: "Testovací židle",
      category: "Nábytek",
      quantity: 2,
      oldQuantity: null,
      unitPrice: "999.00",
      purchaseDate: "2026-11-01",
      inServiceDate: "2026-11-02",
      costCenter: "1010",
      glAccount: "501700",
      roomCode: "9001",
      document: "D-1",
      supplier: "Dodavatel s.r.o.",
      reason: null,
      date: null,
      note: "nákup",
    });
  });

  it("akci pozná i s diakritikou a velkými písmeny", () => {
    const res = parseBaselineSheet(
      sheet([{ Akce: " Vyřadit ", Zdroj: "t:1", "Inv. číslo": "900001", Datum: "30. 9. 2026", Důvod: "nefunkční" }])
    );
    expect(res.errors).toEqual([]);
    expect(res.rows[0].action).toBe("vyradit");
    expect(res.rows[0].date).toBe("2026-09-30");
  });

  it("neznámá akce je chyba řádku", () => {
    const res = parseBaselineSheet(sheet([{ Akce: "smazat", Zdroj: "t:1", "Inv. číslo": "900001" }]));
    expect(res.rows).toEqual([]);
    expect(res.errors).toEqual([{ rowNumber: 2, error: "Neznámá akce „smazat“" }]);
  });

  it("duplicitní Zdroj je chyba na druhém řádku", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001" },
        { Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900002" },
      ])
    );
    expect(res.rows.map((r) => r.assetTag)).toEqual(["900001"]);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].rowNumber).toBe(3);
    expect(res.errors[0].error).toContain("Duplicitní Zdroj");
  });

  it("chybějící Zdroj je chyba", () => {
    const res = parseBaselineSheet(sheet([{ Akce: "doplnit", "Inv. číslo": "900001" }]));
    expect(res.errors).toEqual([{ rowNumber: 2, error: "Chybí Zdroj" }]);
  });

  it("středisko mimo číselník je chyba", () => {
    const res = parseBaselineSheet(sheet([{ Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001", Středisko: "140" }]));
    expect(res.rows).toEqual([]);
    expect(res.errors).toEqual([{ rowNumber: 2, error: "Neznámé středisko 140" }]);
  });

  it("chybějící inventární číslo je chyba kromě zalozit a rozhodnout", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "doplnit", Zdroj: "t:1" },
        { Akce: "zalozit", Zdroj: "t:2", Název: "Nález", Skupina: "Nábytek" },
        { Akce: "rozhodnout", Zdroj: "t:3", Poznámka: "není moje" },
      ])
    );
    expect(res.errors).toEqual([{ rowNumber: 2, error: "Chybí inventární číslo" }]);
    expect(res.rows.map((r) => r.action)).toEqual(["zalozit", "rozhodnout"]);
  });

  it("neplatná cena, datum a Ks jsou chyby řádku", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001", "Pořizovací cena (Kč/ks bez DPH)": "abc" },
        { Akce: "doplnit", Zdroj: "t:2", "Inv. číslo": "900002", "Datum zařazení": "31. 2. 2025" },
        { Akce: "kusy", Zdroj: "t:3", "Inv. číslo": "900003", Ks: 2.5, "Původní ks": 2 },
        { Akce: "kusy", Zdroj: "t:4", "Inv. číslo": "900004", Ks: -1, "Původní ks": 2 },
      ])
    );
    expect(res.rows).toEqual([]);
    expect(res.errors.map((e) => e.rowNumber)).toEqual([2, 3, 4, 5]);
    expect(res.errors[0].error).toBe("Cena není číslo");
    expect(res.errors[1].error).toBe("Neplatné datum zařazení");
    expect(res.errors[2].error).toBe("Neplatný počet kusů");
    expect(res.errors[3].error).toBe("Neplatný počet kusů");
  });

  it("povinné údaje podle akce", () => {
    const res = parseBaselineSheet(
      sheet([
        { Akce: "kusy", Zdroj: "t:1", "Inv. číslo": "900001", Ks: 3 },
        { Akce: "umistit", Zdroj: "t:2", "Inv. číslo": "900002", Datum: "30. 9. 2026" },
        { Akce: "vyradit", Zdroj: "t:3", "Inv. číslo": "900003" },
        { Akce: "zalozit", Zdroj: "t:4", Skupina: "Nábytek" },
      ])
    );
    expect(res.rows).toEqual([]);
    expect(res.errors).toEqual([
      { rowNumber: 2, error: "Chybí Ks nebo Původní ks" },
      { rowNumber: 3, error: "Chybí kód místnosti" },
      { rowNumber: 4, error: "Chybí datum" },
      { rowNumber: 5, error: "Chybí název" },
    ]);
  });

  it("prázdné řádky přeskočí, hlavičku najde pod titulkem a čte list Převzetí", () => {
    const buf = workbook([
      { name: "Návod", rows: [["Tento list se nečte"]] },
      {
        name: "Převzetí",
        rows: [["Balíček převzetí stavu"], [], HEADERS, line({ Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001" }), [], []],
      },
    ]);
    const res = parseBaselineSheet(buf);
    expect(res.errors).toEqual([]);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].rowNumber).toBe(4);
  });

  it("bez listu Převzetí čte první list a přijme kratší název sloupce ceny", () => {
    const headers = HEADERS.map((h) => (h.startsWith("Pořizovací cena") ? "Pořizovací cena" : h));
    const buf = workbook([
      {
        name: "List1",
        rows: [headers, headers.map((h) => ({ Akce: "doplnit", Zdroj: "t:1", "Inv. číslo": "900001", "Pořizovací cena": "50" })[h] ?? "")],
      },
    ]);
    const res = parseBaselineSheet(buf);
    expect(res.errors).toEqual([]);
    expect(res.rows[0].unitPrice).toBe("50.00");
  });

  it("chybějící hlavička a nečitelný soubor jsou chyba souboru (řádek 0)", () => {
    const noHeader = parseBaselineSheet(workbook([{ name: "Převzetí", rows: [["něco"], ["jiného"]] }]));
    expect(noHeader.rows).toEqual([]);
    expect(noHeader.errors).toHaveLength(1);
    expect(noHeader.errors[0].rowNumber).toBe(0);

    const garbage = parseBaselineSheet(Buffer.from("tohle není sešit"));
    expect(garbage.rows).toEqual([]);
    expect(garbage.errors[0].rowNumber).toBe(0);
  });

  it("odmítne soubor nad limit řádků", () => {
    const rows: unknown[][] = [HEADERS];
    for (let i = 0; i <= BASELINE_MAX_ROWS; i++) rows.push(line({ Akce: "rozhodnout", Zdroj: `t:${i}` }));
    const res = parseBaselineSheet(workbook([{ name: "Převzetí", rows }]));
    expect(res.rows).toEqual([]);
    expect(res.errors).toEqual([{ rowNumber: 0, error: `Soubor má víc než ${BASELINE_MAX_ROWS} řádků — rozdělte ho.` }]);
  });
});
