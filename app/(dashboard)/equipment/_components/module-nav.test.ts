import { describe, expect, it } from "vitest";

import { buildModuleNav, moduleNavHrefs, resolveModuleNavActive } from "./module-nav";

/**
 * Navigace modulu Majetek po sekcích (Evidence, Pohyby, Inventura, Reporty).
 *
 * Výčet dnešních odkazů a podmínek je přepsaný z EquipmentModuleNav.tsx před redesignem (HEAD baf139f):
 * žádný dnešní odkaz nesmí zmizet a viditelnost podle oprávnění zůstává stejná.
 */

/** Dnešní odkazy viditelné všem. */
const TODAY_ALL = [
  "/equipment",
  "/equipment/prirazeni",
  "/equipment/rooms",
  "/equipment/plan",
  "/equipment/scan",
  "/equipment/presun",
  "/equipment/inventura",
  "/equipment/reporty",
];
/** Dnes jen `canManageRegister`. */
const TODAY_MANAGE_REGISTER = ["/equipment/inventarizace"];
/** Dnes jen `canAdmin`. */
const TODAY_ADMIN = ["/equipment?scope=all&no_holder=1", "/equipment/settings"];

/**
 * Nový odkaz ze zadání navigace: Pohyby → Požadavky (= záložka Přehledu `?tab=requests`,
 * viz `equipmentListPath` v page.tsx). Stránka existovala i dřív, v navigaci modulu je nově, pro všechny.
 */
const NEW_FOR_ALL = ["/equipment?tab=requests"];

function todayVisible(p: { canAdmin: boolean; canManageRegister: boolean }): string[] {
  return [...TODAY_ALL, ...(p.canManageRegister ? TODAY_MANAGE_REGISTER : []), ...(p.canAdmin ? TODAY_ADMIN : [])];
}

const COMBINATIONS = [
  { canAdmin: false, canManageRegister: false },
  { canAdmin: false, canManageRegister: true },
  { canAdmin: true, canManageRegister: false },
  { canAdmin: true, canManageRegister: true },
];

const section = (nav: ReturnType<typeof buildModuleNav>, id: string) => {
  const s = nav.sections.find((x) => x.id === id);
  if (!s) throw new Error(`chybí sekce ${id}`);
  return s;
};

describe("buildModuleNav — viditelnost odkazů podle oprávnění", () => {
  for (const perms of COMBINATIONS) {
    const label = `canAdmin=${perms.canAdmin}, canManageRegister=${perms.canManageRegister}`;
    const nav = buildModuleNav(perms);

    it(`${label}: množina odkazů = dnešní viditelné odkazy + Požadavky`, () => {
      const expected = new Set([...todayVisible(perms), ...NEW_FOR_ALL]);
      expect(new Set(moduleNavHrefs(nav))).toEqual(expected);
    });

    it(`${label}: žádný dnešní viditelný odkaz nezmizel`, () => {
      const hrefs = moduleNavHrefs(nav);
      for (const href of todayVisible(perms)) expect(hrefs, href).toContain(href);
    });

    it(`${label}: sekce jsou Evidence, Pohyby, Inventura, Reporty v tomto pořadí`, () => {
      expect(nav.sections.map((s) => s.id)).toEqual(["evidence", "pohyby", "inventura", "reporty"]);
      expect(nav.sections.map((s) => s.label)).toEqual(["Evidence", "Pohyby", "Inventura", "Reporty"]);
    });

    it(`${label}: Skladem je v podnavigaci Evidence (jen canAdmin)`, () => {
      const hrefs = section(nav, "evidence").subnav.map((i) => i.href);
      if (perms.canAdmin) expect(hrefs).toContain("/equipment?scope=all&no_holder=1");
      else expect(hrefs).not.toContain("/equipment?scope=all&no_holder=1");
    });

    it(`${label}: Inventarizace je v podnavigaci Inventura (jen canManageRegister)`, () => {
      const hrefs = section(nav, "inventura").subnav.map((i) => i.href);
      if (perms.canManageRegister) expect(hrefs).toContain("/equipment/inventarizace");
      else expect(hrefs).not.toContain("/equipment/inventarizace");
    });

    it(`${label}: settingsHref je /equipment/settings jen s canAdmin, jinak null`, () => {
      expect(nav.settingsHref).toBe(perms.canAdmin ? "/equipment/settings" : null);
    });

    it(`${label}: scanHref je /equipment/scan`, () => {
      expect(nav.scanHref).toBe("/equipment/scan");
    });

    it(`${label}: href každé sekce je její první položka podnavigace`, () => {
      for (const s of nav.sections) expect(s.href, s.id).toBe(s.subnav[0].href);
    });
  }

  it("podnavigace sekcí odpovídá zadání (plná oprávnění)", () => {
    const nav = buildModuleNav({ canAdmin: true, canManageRegister: true });
    expect(section(nav, "evidence").subnav.map((i) => i.label)).toEqual([
      "Přehled",
      "Skladem",
      "Místnosti",
      "Půdorys",
      "Přiřazení",
    ]);
    expect(section(nav, "pohyby").subnav).toEqual([
      { href: "/equipment/presun", label: "Přesun" },
      { href: "/equipment?tab=requests", label: "Požadavky" },
    ]);
    expect(section(nav, "inventura").subnav.map((i) => i.label)).toEqual(["Inventura", "Inventarizace"]);
    expect(section(nav, "reporty").subnav).toEqual([{ href: "/equipment/reporty", label: "Reporty" }]);
  });
});

/** URLSearchParams má stejné rozhraní `get` jako ReadonlyURLSearchParams z next/navigation. */
const active = (pathname: string, query = "") => resolveModuleNavActive(pathname, new URLSearchParams(query));

describe("resolveModuleNavActive — zvýraznění aktivní položky (pravidla jako dnes)", () => {
  it("Přehled: /equipment, /equipment/add, /equipment/[id] i /equipment/[id]/edit", () => {
    for (const p of ["/equipment", "/equipment/add", "/equipment/123", "/equipment/123/edit"]) {
      expect(active(p), p).toMatchObject({ section: "evidence", item: "/equipment" });
    }
  });

  it("Přehled vs. Skladem: s no_holder=1 je aktivní Skladem, Přehled ne", () => {
    expect(active("/equipment", "scope=all&no_holder=1")).toMatchObject({
      section: "evidence",
      item: "/equipment?scope=all&no_holder=1",
    });
    // Skladem jen na samotném /equipment (dnes: pathname === "/equipment")
    expect(active("/equipment/123", "no_holder=1")).toMatchObject({ item: "/equipment" });
    // jiné filtry seznamu nechají aktivní Přehled
    expect(active("/equipment", "scope=all&unassigned=1")).toMatchObject({ item: "/equipment" });
  });

  it("Požadavky (tab=requests) patří do Pohybů; Přehled ani Skladem pak aktivní nejsou", () => {
    expect(active("/equipment", "tab=requests")).toMatchObject({
      section: "pohyby",
      item: "/equipment?tab=requests",
    });
    // přepínač na stránce zachovává no_holder, i tak se ukazují Požadavky
    expect(active("/equipment", "tab=requests&scope=all&no_holder=1")).toMatchObject({
      section: "pohyby",
      item: "/equipment?tab=requests",
    });
  });

  it("ostatní položky podle začátku cesty", () => {
    const cases: [string, string, string][] = [
      ["/equipment/prirazeni", "evidence", "/equipment/prirazeni"],
      ["/equipment/rooms", "evidence", "/equipment/rooms"],
      ["/equipment/rooms/5", "evidence", "/equipment/rooms"],
      ["/equipment/plan", "evidence", "/equipment/plan"],
      ["/equipment/presun", "pohyby", "/equipment/presun"],
      ["/equipment/inventura", "inventura", "/equipment/inventura"],
      ["/equipment/inventura/7", "inventura", "/equipment/inventura"],
      ["/equipment/inventarizace", "inventura", "/equipment/inventarizace"],
      ["/equipment/inventarizace/3", "inventura", "/equipment/inventarizace"],
      ["/equipment/reporty", "reporty", "/equipment/reporty"],
    ];
    for (const [p, s, item] of cases) expect(active(p), p).toMatchObject({ section: s, item });
  });

  it("protokoly (/equipment/protokol/*) patří do Pohybů", () => {
    expect(active("/equipment/protokol/predani").section).toBe("pohyby");
  });

  it("Skenovat a Nastavení mají vlastní zvýraznění, sekce aktivní není", () => {
    expect(active("/equipment/scan")).toEqual({ section: null, item: null, scan: true, settings: false });
    expect(active("/equipment/settings/numbering")).toEqual({
      section: null,
      item: null,
      scan: false,
      settings: true,
    });
  });

  it("stránky bez položky v navigaci (např. import) nezvýrazní nic", () => {
    expect(active("/equipment/import")).toEqual({ section: null, item: null, scan: false, settings: false });
  });
});
