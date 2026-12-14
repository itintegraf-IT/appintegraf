import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ReportyClient from "./page";
import { ReportSummaryView, reportCsvUrl, reportSummaryUrl, type Summary } from "./ReportSummary";

/**
 * Reporty a sestavy (Task 16): hlavička (rozsah, Export CSV, Zpět), souhrnná čísla a tabulky se součtem.
 * Data, parametry URL i CSV (route beze změny) zůstávají; kontroluje se markup a adresy.
 */

const NBSP = " ";
/** Text bez značek; slučují se jen běžné mezery (nezlomitelná mezera z Intl zůstává). */
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/[ \t\r\n]+/g, " ").trim();
const cz = (n: number) => new Intl.NumberFormat("cs-CZ").format(n);

const LONG_ROOM = `R-01 – ${"Velmi dlouhý název místnosti ".repeat(4).trim()}`;
const SUMMARY: Summary = {
  count: 1022,
  totalValue: 4594895.5,
  byCategory: {
    "Výpočetní technika": { count: 1000, value: 4500000 },
    Nábytek: { count: 22, value: 94895.5 },
  },
  byRoom: {
    [LONG_ROOM]: { count: 981, value: 4498025.5 },
    "(bez místnosti)": { count: 41, value: 96870 },
  },
  warrantySoon: 3,
  withoutRoom: 41,
};

describe("adresy souhrnu a exportu (beze změny parametrů)", () => {
  it("souhrn: scope, případně scope_id", () => {
    expect(reportSummaryUrl("all", "")).toBe("/api/equipment/reports/summary?scope=all");
    expect(reportSummaryUrl("room", "7")).toBe("/api/equipment/reports/summary?scope=room&scope_id=7");
  });

  it("Export CSV: scope, format=csv, případně scope_id — stejná route jako dřív", () => {
    expect(reportCsvUrl("all", "")).toBe("/api/equipment/reports/summary?scope=all&format=csv");
    expect(reportCsvUrl("category", "5")).toBe(
      "/api/equipment/reports/summary?scope=category&format=csv&scope_id=5",
    );
  });
});

describe("stránka Reporty — hlavička před načtením", () => {
  const out = renderToStaticMarkup(<ReportyClient />);

  it("nadpis, podtitul a stav Načítání…", () => {
    expect(out).toMatch(/<h1[^>]*>Reporty a sestavy<\/h1>/);
    expect(out).toContain("Hodnoty majetku dle rozsahu");
    expect(out).toContain("Načítání…");
  });

  it("Rozsah: popisek propojený se spouštěčem výběru, výchozí Kompletní", () => {
    expect(out).toMatch(/<label for="report-scope"[^>]*>Rozsah/);
    expect(out).toMatch(/<button[^>]*role="combobox"[^>]*aria-label="Rozsah"[^>]*id="report-scope"/);
    expect(text(out)).toContain("Kompletní");
    // Skupina / Místnost se ukážou až po volbě rozsahu.
    expect(out).not.toContain('id="report-scope-category"');
    expect(out).not.toContain('id="report-scope-room"');
  });

  it("Export CSV je obyčejný odkaz na route s format=csv, sekundární (stránka nemá červenou akci)", () => {
    const link = out.match(/<a [^>]*>(?:(?!<\/a>).)*Export CSV<\/a>/)?.[0] ?? "";
    expect(link).toContain('href="/api/equipment/reports/summary?scope=all&amp;format=csv"');
    expect(link).toContain("bg-[var(--mj-surface-raised)]");
    expect(out).not.toContain("--mj-action,var(--mj-primary)");
  });

  it("Zpět vede na /equipment", () => {
    expect(out).toMatch(/<a [^>]*href="\/equipment"[^>]*>Zpět<\/a>/);
  });
});

describe("souhrn — čísla a tabulky se součtem", () => {
  const out = renderToStaticMarkup(<ReportSummaryView summary={SUMMARY} />);
  const tables = out.match(/<table[\s\S]*?<\/table>/g) ?? [];

  it("čtyři souhrnná čísla se stejnými popisky", () => {
    const t = text(out);
    expect(t).toContain(`Položek ${cz(1022)}`);
    expect(t).toContain(`Celková hodnota ${cz(4594895.5)} Kč`);
    expect(t).toContain("Záruka do 30 dní 3");
    expect(t).toContain("Bez místnosti 41");
    expect(cz(1022)).toBe(`1${NBSP}022`);
  });

  it("dvě tabulky s nadpisy Podle skupiny / Podle místnosti", () => {
    expect(out).toMatch(/<h2[^>]*>Podle skupiny<\/h2>/);
    expect(out).toMatch(/<h2[^>]*>Podle místnosti<\/h2>/);
    expect(tables).toHaveLength(2);
  });

  it("řádky: název jako záhlaví řádku, počet a hodnota vpravo s tabular-nums", () => {
    const byCategory = tables[0] ?? "";
    expect(byCategory).toMatch(/<th scope="row" title="Nábytek"[^>]*>Nábytek<\/th>/);
    const cells = byCategory.match(/<td[^>]*>[^<]*<\/td>/g) ?? [];
    expect(cells.some((c) => c.includes("text-right tabular-nums") && c.includes(`>${cz(1000)}<`))).toBe(true);
    expect(cells.some((c) => c.includes("text-right tabular-nums") && c.includes(`>${cz(94895.5)} Kč<`))).toBe(true);
  });

  it("součtový řádek Celkem = count a totalValue odpovědi, v obou tabulkách", () => {
    for (const table of tables) {
      const foot = table.match(/<tfoot>[\s\S]*<\/tfoot>/)?.[0] ?? "";
      expect(text(foot)).toBe(`Celkem ${cz(1022)} ${cz(4594895.5)} Kč`);
      expect(foot).toContain("font-bold");
    }
  });

  it("místnosti: dlouhý název se zkrátí s title, „(bez místnosti)“ zůstává, seznam se posouvá", () => {
    const byRoom = tables[1] ?? "";
    expect(byRoom).toContain(`title="${LONG_ROOM}"`);
    expect(byRoom).toMatch(/<th scope="row"[^>]*class="[^"]*truncate/);
    expect(byRoom).toContain(">(bez místnosti)</th>");
    expect(out).toMatch(/<div class="[^"]*max-h-\[596px\][^"]*overflow-y-auto[^"]*"><table/);
  });

  it("prázdný rozsah: tabulky bez řádků, součet 0", () => {
    const empty = renderToStaticMarkup(
      <ReportSummaryView
        summary={{ count: 0, totalValue: 0, byCategory: {}, byRoom: {}, warrantySoon: 0, withoutRoom: 0 }}
      />,
    );
    expect(empty.match(/<tbody[^>]*><\/tbody>/g)).toHaveLength(2);
    expect(text(empty)).toContain("Celkem 0 0 Kč");
  });
});
