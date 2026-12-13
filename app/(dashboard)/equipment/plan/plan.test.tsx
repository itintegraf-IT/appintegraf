import type { ReactElement } from "react";
import { readFileSync } from "fs";
import path from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { assignPanelVariants } from "./assign-panel";
import { PLAN_COLOR_INPUT_FALLBACK, PLAN_DRAFT_COLOR, PLAN_LABEL_COLOR } from "./canvas-colors";
import FloorPlanClient from "./FloorPlanClient";

/**
 * Půdorys (`/equipment/plan`) v novém vzhledu (Task 11 vlny 1): výchozí stav stránky před načtením
 * plánů (renderToStaticMarkup bez efektů) a kontrola, že kreslení plátna používá stejné barvy jako dřív.
 * Interakce s plátnem a panely testuje Playwright (e2e/majetek-ui.spec.ts).
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";
/** Markup obrazovky bez obsahu zavřených dialogů (plovoucí vrstvy mají vlastní hlavní akci). */
const screenOnly = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
const primaryCount = (markup: string) => screenOnly(markup).split(PRIMARY_MARK).length - 1;

describe("půdorys — výchozí stav", () => {
  it("hlavička: nadpis, podtitul a odkaz Seznam místností", () => {
    const out = html(<FloorPlanClient canAdmin canWrite />);
    expect(out).toContain(">Půdorys</h1>");
    expect(out).toContain("Interaktivní plán místností – kreslení, přiřazení a přesun majetku");
    expect(out).toMatch(/<a[^>]*href="\/equipment\/rooms"[^>]*>[\s\S]*?Seznam místností<\/a>/);
  });

  it("bez půdorysů: prázdný stav se stejným textem", () => {
    expect(html(<FloorPlanClient canAdmin canWrite />)).toContain("Zatím žádný půdorys. Nahrajte PDF 1NP / 2NP.");
  });

  it("správce vidí Nahrát půdorys jako sekundární tlačítko; v klidu žádná červená akce", () => {
    const out = html(<FloorPlanClient canAdmin canWrite />);
    expect(out).toMatch(/<button[^>]*>[\s\S]*?Nahrát půdorys<\/button>/);
    expect(primaryCount(out)).toBe(0);
  });

  it("bez práva správy nevidí Nahrát půdorys", () => {
    expect(html(<FloorPlanClient canAdmin={false} canWrite />)).not.toContain("Nahrát půdorys");
  });
});

describe("plátno půdorysu beze změny", () => {
  it("barvy kreslení jsou stejné hodnoty jako před redesignem", () => {
    expect(PLAN_DRAFT_COLOR).toBe("#dc2626");
    expect(PLAN_LABEL_COLOR).toBe("#111");
    expect(PLAN_COLOR_INPUT_FALLBACK).toBe("#ef4444");
  });

  it("SVG kreslí rozpracovaný polygon a popisky přes tyto konstanty", () => {
    const source = readFileSync(path.join(__dirname, "FloorPlanClient.tsx"), "utf8");
    expect(source).toContain("fill={PLAN_LABEL_COLOR}");
    expect(source.match(/stroke=\{PLAN_DRAFT_COLOR\}/g)).toHaveLength(2);
    expect(source.match(/fill=\{PLAN_DRAFT_COLOR\}/g)).toHaveLength(2);
    expect(source.match(/PLAN_COLOR_INPUT_FALLBACK\}/g)).toHaveLength(2);
  });
});

describe("panel přiřazení obkreslené oblasti — jediná primární akce", () => {
  const primaries = (variants: string[]) => variants.filter((v) => v === "primary").length;

  it("nahrazení tvaru vybrané místnosti: primární je Uložit jako nový tvar, Vytvořit / Přiřadit sekundární", () => {
    const v = assignPanelVariants(true);
    expect(v.replace).toBe("primary");
    // Záložky se vylučují: vidět je „Uložit jako nový tvar“ + buď Vytvořit, nebo Přiřadit.
    expect(primaries([v.replace, v.create])).toBe(1);
    expect(primaries([v.replace, v.link])).toBe(1);
  });

  it("bez vybrané místnosti (tlačítko nahrazení není vidět): primární je odeslání aktivní záložky", () => {
    const v = assignPanelVariants(false);
    expect(v.create).toBe("primary");
    expect(v.link).toBe("primary");
    expect(primaries([v.create])).toBe(1);
    expect(primaries([v.link])).toBe(1);
  });

  it("FloorPlanClient bere varianty všech tří tlačítek z assignPanelVariants podle vybrané místnosti", () => {
    const source = readFileSync(path.join(__dirname, "FloorPlanClient.tsx"), "utf8");
    expect(source).toContain("assignPanelVariants(Boolean(selectedRoomId && selectedRoom))");
    expect(source).toMatch(/variant=\{assignVariants\.replace\}[\s\S]*?replacePolygon\(\)/);
    expect(source).toMatch(/variant=\{assignVariants\.create\}[\s\S]*?saveNewRoom\(\)/);
    expect(source).toMatch(/variant=\{assignVariants\.link\}[\s\S]*?linkExistingRoom\(\)/);
  });
});
