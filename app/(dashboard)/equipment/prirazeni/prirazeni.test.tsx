import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Přiřazení majetku (`/equipment/prirazeni`) v novém vzhledu (Task 13, vzor Main).
 *
 * Klientská komponenta i server stránka se renderují přes renderToStaticMarkup (prostředí node, bez jsdom);
 * data a oprávnění stránky jsou podvržené. Kontrolují se zachované sloupce, akce (cíle, `target`, popisky,
 * přístupné názvy), řazení a přepínač zobrazení jen pro `seeAll`, prázdný stav a žádná červená primární akce
 * (obrazovka žádnou hlavní akci nemá). Interakce testuje Playwright.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/equipment/prirazeni",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const state = vi.hoisted(() => ({
  canRead: true,
  canWrite: false,
  admin: false,
  rows: [] as unknown[],
  where: null as unknown,
}));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "7" } }) }));
vi.mock("@/lib/auth-utils", () => ({
  hasModuleAccess: async (_userId: number, _module: string, level: string) =>
    level === "read" ? state.canRead : state.canWrite,
  isAdmin: async () => state.admin,
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_assignments: {
      findMany: async (args: { where: unknown }) => {
        state.where = args.where;
        return state.rows;
      },
    },
  },
}));

import { EquipmentPrirazeniClient, type PrirazeniRow } from "../EquipmentPrirazeniClient";
import EquipmentPrirazeniPage from "./page";

const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Třída primárního tlačítka sady (podle ní se počítají červené akce). */
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";

function row(overrides: Partial<PrirazeniRow> = {}): PrirazeniRow {
  return {
    id: 3,
    userId: 10,
    assignedAt: "2026-11-18T10:00:00.000Z",
    userName: "Testová Jana",
    userPosition: "Účetní",
    userDepartment: "Ekonomika",
    equipmentId: 41,
    equipmentName: "Notebook testovací",
    equipmentBrandModel: "Značka X1",
    serialNumber: "SN-1",
    categoryName: "Výpočetní technika",
    ageText: "1 rok",
    ageFromRecord: false,
    ...overrides,
  };
}

function tagsOf(markup: string, tag: string): string[] {
  return markup.match(new RegExp(`<${tag}\\b[^>]*>`, "g")) ?? [];
}

function attrOf(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

function headers(markup: string): string[] {
  return [...markup.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
}

function linkTo(markup: string, href: string): string | undefined {
  return tagsOf(markup, "a").find((a) => attrOf(a, "href") === href);
}

describe("EquipmentPrirazeniClient — tabulka (vzor Main)", () => {
  const rows = [row(), row({ id: 4, serialNumber: null, categoryName: null, ageFromRecord: true, equipmentBrandModel: "" })];
  const out = html(<EquipmentPrirazeniClient rows={rows} seeAll sort="predano" dir="desc" view="table" />);

  it("sloupce jako dnes (Kategorie jen pro seeAll), tabulka sady s přístupným názvem", () => {
    expect(headers(out)).toEqual(["Zaměstnanec", "Vybavení", "Kategorie", "Sériové č.", "Stáří", "Předáno", "Protokoly"]);
    expect(out).toContain('aria-label="Aktivní přiřazení"');
    expect(out).toContain('data-dense="true"');
  });

  it("protokoly a detail: stejné cíle, target/rel a popisky, přístupné názvy = dnešní texty", () => {
    const predani = linkTo(out, "/equipment/protokol/predani?assignmentId=3");
    const vraceni = linkTo(out, "/equipment/protokol/vraceni?assignmentId=3");
    expect(predani).toBeDefined();
    expect(vraceni).toBeDefined();
    for (const [a, label, title] of [
      [predani!, "Předání", "Předávací protokol"],
      [vraceni!, "Vrácení", "Protokol o vrácení"],
    ] as const) {
      expect(attrOf(a, "aria-label")).toBe(label);
      expect(attrOf(a, "title")).toBe(title);
      expect(attrOf(a, "target")).toBe("_blank");
      expect(attrOf(a, "rel")).toBe("noopener noreferrer");
    }
    const detail = tagsOf(out, "a").find((a) => attrOf(a, "aria-label") === "Detail");
    expect(attrOf(detail!, "href")).toBe("/equipment/41");
    expect(attrOf(detail!, "target")).toBeUndefined();
  });

  it("akce řádku jsou ikonová ghost tlačítka 32 × 32 px s ikonou skrytou pro čtečky", () => {
    const actions = tagsOf(out, "a").filter((a) => ["Předání", "Vrácení", "Detail"].includes(attrOf(a, "aria-label") ?? ""));
    expect(actions).toHaveLength(6);
    for (const a of actions) {
      expect(attrOf(a, "class")).toMatch(/(^|\s)h-8(\s|$)/);
      expect(attrOf(a, "class")).toMatch(/(^|\s)w-8(\s|$)/);
      expect(attrOf(a, "class")).toContain("bg-transparent");
    }
    expect(out).not.toMatch(/>(Předání|Vrácení|Detail)</);
  });

  it("název vybavení vede na kartu položky a dlouhý text se zkrátí s plným title", () => {
    const name = tagsOf(out, "a").find((a) => attrOf(a, "title") === "Notebook testovací");
    expect(attrOf(name!, "href")).toBe("/equipment/41");
    expect(attrOf(name!, "class")).toContain("truncate");
    expect(out).toContain("Značka X1");
    expect(out).toContain('title="Testová Jana"');
    expect(out).toContain("Účetní");
    expect(out).toContain("Ekonomika");
  });

  it("hodnoty: datum česky vpravo s tabular-nums, pomlčky u chybějících hodnot, „od zápisu“", () => {
    expect(out).toMatch(/<td[^>]*text-right tabular-nums[^>]*>18\. 11\. 2026<\/td>/);
    expect(out).toContain("SN-1");
    expect(out).toContain(">—</td>");
    expect(out.match(/od zápisu/g)).toHaveLength(1);
    expect(out).toContain("1 rok");
  });

  it("počet, řazení (Select), směr a přepínač Seznam / Karty", () => {
    expect(out).toMatch(/Aktivních přiřazení: <strong[^>]*>2<\/strong>/);
    expect(out).toContain('aria-label="Řadit podle"');
    expect(out).toContain("Datum předání");
    expect(out).toMatch(/<button type="button"[^>]*title="Sestupně"[^>]*>.*Sestupně<\/button>/);
    const toggles = tagsOf(out, "button").filter((b) => attrOf(b, "aria-pressed") !== undefined);
    expect(toggles.map((b) => attrOf(b, "aria-pressed"))).toEqual(["true", "false"]);
    expect(out).toContain('aria-label="Zobrazení"');
    expect(out).toContain("Seznam");
    expect(out).toContain("Karty");
  });

  it("žádná červená primární akce, žádné barvy IGIS v markupu", () => {
    expect(out).not.toContain(PRIMARY_MARK);
    expect(out).not.toMatch(/\b(bg|text|border)-(gray|red|white)\b|-(gray|red)-\d{2,3}\b/);
  });
});

describe("EquipmentPrirazeniClient — bez seeAll (jen vlastní přiřazení)", () => {
  it("bez sloupce Kategorie, bez řazení a přepínače; karty se nezobrazí ani s view=cards", () => {
    const out = html(<EquipmentPrirazeniClient rows={[row()]} seeAll={false} sort="predano" dir="desc" view="cards" />);
    expect(headers(out)).toEqual(["Zaměstnanec", "Vybavení", "Sériové č.", "Stáří", "Předáno", "Protokoly"]);
    expect(out).not.toContain("Řadit podle");
    expect(out).not.toContain("aria-pressed");
    expect(out).toContain("<table");
    expect(out).toContain('href="/equipment/protokol/predani?assignmentId=3"');
  });
});

describe("EquipmentPrirazeniClient — karty podle zaměstnance", () => {
  const rows = [
    row({ id: 3, userId: 10, userName: "Zkušební Petr", userPosition: null, userDepartment: null }),
    row({ id: 4, userId: 11, userName: "Testová Jana" }),
    row({ id: 5, userId: 11, userName: "Testová Jana", equipmentName: "Monitor", categoryName: null }),
  ];
  const out = html(<EquipmentPrirazeniClient rows={rows} seeAll sort="predano" dir="desc" view="cards" />);

  it("skupiny seřazené podle jména, pozice · oddělení, počet položek česky", () => {
    const groups = [...out.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1]);
    expect(groups).toEqual(["Testová Jana", "Zkušební Petr"]);
    expect(out).toContain("Účetní · Ekonomika");
    expect(out).toContain(">2 položky<");
    expect(out).toContain(">1 položka<");
    expect(out).not.toContain("<table");
  });

  it("položka: odkaz, kategorie jako štítek, S/N, stáří, datum předání a protokoly", () => {
    expect(linkTo(out, "/equipment/protokol/vraceni?assignmentId=5")).toBeDefined();
    expect(out).toContain("Výpočetní technika");
    expect(out).toContain("S/N: SN-1");
    expect(out).toContain("Stáří: 1 rok");
    expect(out).toContain("Předáno: 18. 11. 2026");
    expect(out).not.toContain(PRIMARY_MARK);
  });
});

describe("EquipmentPrirazeniClient — prázdný stav", () => {
  it("text beze změny, bez tabulky", () => {
    const out = html(<EquipmentPrirazeniClient rows={[]} seeAll sort="predano" dir="desc" view="table" />);
    expect(out).toContain("Žádná aktivní přiřazení – veškerý majetek je na skladě.");
    expect(out).toMatch(/Aktivních přiřazení: <strong[^>]*>0<\/strong>/);
    expect(out).not.toContain("<table");
  });
});

describe("stránka /equipment/prirazeni", () => {
  beforeEach(() => {
    state.canRead = true;
    state.canWrite = false;
    state.admin = false;
    state.where = null;
    state.rows = [
      {
        id: 3,
        user_id: 7,
        assigned_at: new Date("2026-11-18T10:00:00.000Z"),
        users_equipment_assignments_user_idTousers: {
          first_name: "Jana",
          last_name: "Testová",
          position: "Účetní",
          department_name: "Ekonomika",
        },
        equipment_items: {
          id: 41,
          name: "Notebook testovací",
          brand: "Značka",
          model: "X1",
          serial_number: "SN-1",
          purchase_date: null,
          created_at: new Date("2025-01-10T00:00:00.000Z"),
          equipment_categories: { name: "Výpočetní technika" },
        },
      },
    ];
  });

  const render = async (params: Record<string, string> = {}) =>
    html(await EquipmentPrirazeniPage({ searchParams: Promise.resolve(params) }));

  it("nadpis, popis pro správce a odkaz zpět na evidenci (sekundární, ne červený)", async () => {
    state.canWrite = true;
    const out = await render();
    expect(out).toMatch(/<h1[^>]*>Přiřazení majetku<\/h1>/);
    expect(out).toContain("Všechna aktivní přiřazení – tisk předávacího protokolu a protokolu o vrácení");
    const back = linkTo(out, "/equipment?scope=all");
    expect(back).toBeDefined();
    expect(out).toMatch(/href="\/equipment\?scope=all"[^>]*>.*Evidence vybavení<\/a>/);
    expect(out).not.toContain(PRIMARY_MARK);
    expect(state.where).toEqual({ returned_at: null });
    expect(out).toContain("Kategorie");
    expect(out).toContain("od zápisu");
  });

  it("bez práva zápisu: jen vlastní přiřazení a krátký popis", async () => {
    const out = await render({ view: "cards" });
    expect(out).toContain("Vaše aktivní přiřazení – tisk protokolů");
    expect(state.where).toEqual({ returned_at: null, user_id: 7 });
    expect(out).not.toContain("Řadit podle");
    expect(out).toContain("<table");
  });

  it("správce vidí karty přes ?view=cards", async () => {
    state.admin = true;
    const out = await render({ view: "cards" });
    expect(out).not.toContain("<table");
    expect(out).toMatch(/<h3[^>]*>Testová Jana<\/h3>/);
  });

  it("bez práva čtení 404 (beze změny)", async () => {
    state.canRead = false;
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
