import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Stránky Nastavení v novém vzhledu (Task 15, artboard Nastaveni) — úvodní vykreslení klientů.
 *
 * Vitest běží bez DOM: efekty (načítání přes fetch) se nespustí, kontroluje se tedy výchozí obrazovka:
 * nadpis a texty jako dřív, odkaz Zpět se stejným cílem, nejvýš jedna červená akce, žádný nativní vzhled IGIS.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined, replace: () => undefined }),
  usePathname: () => "/equipment/settings",
  useSearchParams: () => new URLSearchParams(),
}));

import AccessSettingsClient from "./access/AccessSettingsClient";
import CategoriesSettingsClient from "./categories/CategoriesSettingsClient";
import PriceImportClient from "./ceny/PriceImportClient";
import DataPrepClient from "./data-prep/DataPrepClient";
import EquipmentImportClient from "../import/page";
import LabelsSettingsClient from "./labels/LabelsSettingsClient";
import NotificationsSettingsClient from "./notifications/NotificationsSettingsClient";
import { NumberingSettingsClient } from "./numbering/NumberingSettingsClient";

const html = (el: ReactElement) => renderToStaticMarkup(el);
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");
const classesOf = (tag: string | undefined) => decode((tag ?? "").match(/\sclass="([^"]*)"/)?.[1] ?? "").split(/\s+/);
const tags = (markup: string, name: string): string[] => markup.match(new RegExp(`<${name}(\\s[^>]*)?>`, "g")) ?? [];
const textOf = (markup: string) =>
  decode(markup.replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
const withoutDialogs = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
const PRIMARY_BG = "bg-[var(--mj-action,var(--mj-primary))]";
/** Prvky (tlačítka i odkazy) ve vzhledu hlavní akce, mimo zavřené dialogy. */
const primaries = (markup: string) =>
  [...tags(withoutDialogs(markup), "button"), ...tags(withoutDialogs(markup), "a")].filter((t) => classesOf(t).includes(PRIMARY_BG));
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
function linkWithText(markup: string, text: string): string | undefined {
  for (const m of markup.matchAll(/(<a\s[^>]*>)([\s\S]*?)<\/a>/g)) if (textOf(m[2]) === text) return m[1];
  return undefined;
}
function buttonWithText(markup: string, text: string): string | undefined {
  for (const m of markup.matchAll(/(<button[^>]*>)([\s\S]*?)<\/button>/g)) if (textOf(m[2]) === text) return m[1];
  return undefined;
}
/** Hlavička stránky nastavení: drobečková cesta (prostý text), h1, odkaz Zpět na rozcestník. */
function expectSettingsHeader(markup: string, crumb: string, h1: string) {
  expect(markup).toContain(`Nastavení majetku / ${crumb}`);
  expect(textOf(markup.match(/<h1[^>]*>[\s\S]*?<\/h1>/)?.[0] ?? "")).toBe(h1);
  expect(attr(linkWithText(markup, "Zpět") ?? "", "href")).toBe("/equipment/settings");
}

describe("Inventární čísla", () => {
  const props = { start: 100801, lastIssued: 100868, maxInDb: 100868, minAllowed: 100869, nextTag: "100869" };

  it("hlavička, stav řady (KeyValue) a jediná červená akce Změnit start řady…", () => {
    const out = html(<NumberingSettingsClient {...props} />);
    expectSettingsHeader(out, "Inventární čísla", "Inventární čísla");
    expect(textOf(out)).toContain("Start řady 100801 Nejvyšší číslo řady v aplikaci 100868 Poslední vydané aplikací 100868 Další přidělené číslo 100869");
    expect(primaries(out)).toHaveLength(1);
    const submit = buttonWithText(out, "Změnit start řady…")!;
    expect(attr(submit, "type")).toBe("submit");
    expect(submit).toMatch(/\sdisabled=""/);
    expect(classesOf(submit)).toContain(PRIMARY_BG);
  });

  it("pole: popisek, nápověda se stejným id jako dřív, numerická klávesnice a vzorový text", () => {
    const out = html(<NumberingSettingsClient {...props} />);
    const input = tags(out, "input")[0];
    expect(attr(input, "id")).toBe("series-last");
    expect(attr(input, "inputMode") ?? attr(input, "inputmode")).toBe("numeric");
    expect(attr(input, "placeholder")).toBe("např. 100875");
    expect(attr(input, "aria-describedby")).toBe("series-last-hint");
    expect(out).toMatch(/<label[^>]*for="series-last"[^>]*>Nejvyšší použité inventární číslo drobného majetku \(i z dřívější evidence\)<\/label>/);
    expect(out).toContain(
      'id="series-last-hint"',
    );
  });

  it("nenastavená řada: hláška jako status, tlačítko Nastavit řadu…, hodnoty nenastaven / —", () => {
    const out = html(<NumberingSettingsClient start={null} lastIssued={null} maxInDb={null} minAllowed={100001} nextTag={null} />);
    expect(textOf(out)).toContain("Start řady nenastaven Nejvyšší číslo řady v aplikaci — Poslední vydané aplikací — Další přidělené číslo —");
    const notice = out.match(/<div[^>]*role="status"[^>]*>[\s\S]*?<\/div><\/div>/)?.[0] ?? "";
    expect(textOf(notice)).toBe("Řada zatím není nastavená. Dokud ji nenastavíte, nový majetek s automatickým číslem nejde uložit.");
    expect(buttonWithText(out, "Nastavit řadu…")).toBeDefined();
  });
});

describe("Přístupy", () => {
  it("hlavička, výběr uživatele s popiskem Uživatel, zakázané Uložit přístupy jako jediná červená akce, karta Aktuální nahlížení", () => {
    const out = html(<AccessSettingsClient />);
    expectSettingsHeader(out, "Přístupy", "Přístupy nahlížení");
    expect(out).toContain("Přiřazení skupin majetku uživatelům (read)");
    expect(out).toMatch(/<label[^>]*for="access-user"[^>]*>Uživatel<\/label>/);
    expect(textOf(out)).toContain("— Vyberte uživatele —");
    const save = buttonWithText(out, "Uložit přístupy")!;
    expect(save).toMatch(/\sdisabled=""/);
    expect(primaries(out)).toEqual([save]);
    expect(out).toMatch(/<h2[^>]*>Aktuální nahlížení<\/h2>/);
  });
});

describe("Skupiny majetku", () => {
  it("hlavička, formulář Nová skupina s popisky, Přidat skupinu jako jediná červená akce, prázdná tabulka", () => {
    const out = html(<CategoriesSettingsClient />);
    expectSettingsHeader(out, "Skupiny majetku", "Skupiny majetku");
    expect(out).toContain("Přidání, úprava a mazání skupin a zodpovědných uživatelů");
    expect(out).toMatch(/<h2[^>]*>Nová skupina<\/h2>/);
    for (const [id, label] of [
      ["category-name", "Název"],
      ["category-code", "Kód"],
      ["category-description", "Popis"],
      ["category-responsible", "Zodpovědný uživatel"],
    ]) {
      expect(out).toMatch(new RegExp(`<label[^>]*for="${id}"[^>]*>${label}</label>`));
    }
    expect(textOf(out)).toContain("— Zodpovědný uživatel —");
    expect(textOf(out)).toContain(
      "Tisknout štítky Vypněte u skupin, které se inventarizují podle dokladů (auta, budovy, software) — nebudou ve filtru Bez štítku.",
    );
    const checkbox = tags(out, "input").find((t) => attr(t, "type") === "checkbox")!;
    expect(checkbox).toMatch(/\schecked=""/);
    const add = buttonWithText(out, "Přidat skupinu")!;
    expect(primaries(out)).toEqual([add]);
    expect(buttonWithText(out, "Zrušit")).toBeUndefined();
    expect(textOf(out)).toContain("Název Kód Zodpovědný Položek Štítky Stav Akce Zatím žádné skupiny. Přidejte první výše.");
  });
});

describe("Štítky / mřížka A4", () => {
  it("hlavička, načítání, pole s popisky, rozměry zakázané bez vlastních rozměrů, Uložit jako jediná červená akce", () => {
    const out = html(<LabelsSettingsClient />);
    expectSettingsHeader(out, "Štítky / mřížka A4", "Štítky / mřížka A4");
    expect(out).toContain("Rozložení QR štítků na arch A4 — jeden formát pro majetek i místnosti");
    expect(textOf(out)).toContain("Načítání…");
    expect(out).toMatch(/<label[^>]*for="labels-template"[^>]*>Výchozí šablona<\/label>/);
    expect(out).toMatch(/<label[^>]*for="labels-owner-text"[^>]*>Text vlastníka na štítku<\/label>/);
    expect(textOf(out)).toContain("Prázdné pole = štítek bez řádku vlastníka.");
    expect(textOf(out)).toContain("Použít vlastní rozměry (mm) místo vestavěné šablony");
    const numbers = tags(out, "input").filter((t) => attr(t, "type") === "number");
    expect(numbers).toHaveLength(8);
    expect(numbers.every((t) => /\sdisabled=""/.test(t))).toBe(true);
    for (const label of ["Sloupce", "Řádky", "Šířka štítku (mm)", "Výška štítku (mm)", "Horní okraj (mm)", "Levý okraj (mm)", "Mezera sloupců (mm)", "Mezera řádků (mm)"]) {
      expect(out).toContain(`>${label}</label>`);
    }
    expect(primaries(out)).toEqual([buttonWithText(out, "Uložit")]);
    expect(buttonWithText(out, "Obnovit ze šablony")).toBeDefined();
    expect(attr(linkWithText(out, "Zpět na místnosti") ?? "", "href")).toBe("/equipment/rooms");
    expect(out).toMatch(/<h2[^>]*>Náhled A4<\/h2>/);
    expect(out).toContain("bg-[var(--mj-paper)]");
  });
});

describe("Notifikace pohybů", () => {
  it("hlavička s popisem, úvodní text a načítání (bez akcí, dokud se nenačte)", () => {
    const out = html(<NotificationsSettingsClient />);
    expectSettingsHeader(out, "Notifikace pohybů", "Notifikace pohybů");
    expect(textOf(out)).toContain(
      "Při přesunu a přiřazení se aplikace zeptá, zda poslat notifikaci držiteli a účtárně (oddělení Účetnictví). Zde přidáte další příjemce.",
    );
    expect(textOf(out)).toContain(
      "Při přidělení, vrácení nebo přesunu majetku dostanou vybraní uživatelé in-app notifikaci a (pokud mají zapnuté e-maily pro majetek) i e-mail s odkazem na protokol. Načítám…",
    );
    expect(primaries(out)).toEqual([]);
  });
});

describe("Ceny z ABRA Gen", () => {
  it("bez náhledu je jedinou červenou akcí Náhled (Zapsat vybrané ceny se objeví až s náhledem); importy bez legacy tříd IGIS", () => {
    const out = html(<PriceImportClient />);
    expectSettingsHeader(out, "Ceny z ABRA Gen", "Ceny z ABRA Gen");
    expect(primaries(out)).toEqual([buttonWithText(out, "Náhled")]);
    expect(out).not.toMatch(/bg-primary|text-muted-foreground|border-border|bg-card/);
    expect(out).toMatch(/<section[^>]*aria-label="Soubor"/);
  });
});

describe("Příprava dat", () => {
  it("hlavička, dva kroky jako karty s nadpisy (aria-labelledby) a Načíst náhled; bez červené akce", () => {
    const out = html(<DataPrepClient />);
    expectSettingsHeader(out, "Příprava dat", "Příprava dat");
    expect(out).toMatch(/<section[^>]*aria-labelledby="prep-rooms"/);
    expect(out).toMatch(/<section[^>]*aria-labelledby="prep-holders"/);
    expect(out).toMatch(/<h2 id="prep-rooms"[^>]*>\s*1\. Místnosti podle textu umístění\s*<\/h2>/);
    expect(out).toMatch(/<h2 id="prep-holders"[^>]*>\s*2\. Držitelé z poznámek\s*<\/h2>/);
    expect(out.match(/>Načíst náhled<\/button>/g)).toHaveLength(2);
    expect(primaries(out)).toEqual([]);
  });
});

describe("Import z Excelu", () => {
  it("hlavička, Zpět na přehled majetku jako dřív, oblast pro soubor, Náhled a Importovat (jediná červená, zakázaná bez náhledu)", () => {
    const out = html(<EquipmentImportClient />);
    expect(out).toContain("Nastavení majetku / Import z Excelu");
    expect(textOf(out.match(/<h1[^>]*>[\s\S]*?<\/h1>/)?.[0] ?? "")).toBe("Import majetku z Excelu");
    expect(textOf(out)).toContain(
      "Záložky majetek, kategorie a místnosti. Položky vzniknou jako nezařazené (bez místnosti), původní umístění se uloží jako nápověda pro inventuru.",
    );
    expect(attr(linkWithText(out, "Zpět") ?? "", "href")).toBe("/equipment");
    expect(textOf(out)).toContain("Přetáhněte soubor sem nebo klikněte pro výběr Excel .xlsx / .xls (vzor: Podklady pro inventuru majetku) Vybrat soubor");
    const file = tags(out, "input").find((t) => attr(t, "type") === "file")!;
    expect(attr(file, "accept")).toBe(".xlsx,.xls");
    expect(buttonWithText(out, "Náhled")).toMatch(/\sdisabled=""/);
    const commit = buttonWithText(out, "Importovat nezařazený majetek")!;
    expect(commit).toMatch(/\sdisabled=""/);
    expect(primaries(out)).toEqual([commit]);
  });
});
