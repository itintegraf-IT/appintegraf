import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Markup navigace modulu (EquipmentModuleNav) a potvrzovacího dialogu (EquipmentDialog) v novém vzhledu.
 * next/navigation je podvržené (vitest běží bez Next.js), interakce testuje Playwright.
 */

const nav = vi.hoisted(() => ({ pathname: "/equipment", query: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.query),
}));

import { EquipmentDialog } from "./EquipmentDialog";
import { EquipmentModuleNav, scrollActiveNavIntoView } from "./EquipmentModuleNav";
import { buttonClasses } from "./ui/Button";

const html = (el: ReactElement) => renderToStaticMarkup(el);

const classLists = (markup: string) => [...markup.matchAll(/\sclass="([^"]*)"/g)].map((m) => m[1]);

/** Odkaz s daným href (s &amp; jako v markupu). */
function link(markup: string, href: string): string | undefined {
  const escaped = href.replace(/&/g, "&amp;").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return markup.match(new RegExp(`<a[^>]*href="${escaped}"[^>]*>`))?.[0];
}

const isCurrent = (markup: string, href: string) => link(markup, href)?.includes('aria-current="page"') ?? false;

/** Hodnota atributu class prvku (první shoda vzoru otevírací značky). */
function classOf(markup: string, tag: RegExp): string {
  const open = markup.match(tag)?.[0];
  expect(open, String(tag)).toBeDefined();
  return open!.match(/\sclass="([^"]*)"/)?.[1] ?? "";
}

/** Třídy z markupu (renderToStaticMarkup escapuje & jako &amp;). */
const tokens = (cls: string) => cls.replace(/&amp;/g, "&").split(/\s+/).filter(Boolean);
/** Třídy, které platí od šířky sm výše (bez variant max-sm:), seřazené pro porovnání. */
const fromSm = (cls: string) => tokens(cls).filter((t) => !t.startsWith("max-sm:")).sort();

beforeEach(() => {
  nav.pathname = "/equipment";
  nav.query = "";
});

describe("EquipmentModuleNav", () => {
  it("horní lišta: sekce, Skenovat a Nastavení (canAdmin); podnavigace aktivní sekce", () => {
    const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
    expect(out).toContain('aria-label="Navigace modulu Majetek"');
    for (const label of ["Evidence", "Pohyby", "Inventura", "Reporty", "Skenovat"]) expect(out).toContain(`>${label}<`);
    expect(link(out, "/equipment/settings")).toContain('aria-label="Nastavení modulu"');
    // podnavigace Evidence: Přehled, Skladem, Místnosti, Půdorys, Přiřazení
    for (const href of [
      "/equipment",
      "/equipment?scope=all&no_holder=1",
      "/equipment/rooms",
      "/equipment/plan",
      "/equipment/prirazeni",
    ]) {
      expect(link(out, href), href).toBeDefined();
    }
    // podnavigace jiné sekce se nevykreslí
    expect(link(out, "/equipment/inventarizace")).toBeUndefined();
  });

  it("bez oprávnění správce: žádné Skladem ani Nastavení", () => {
    const out = html(<EquipmentModuleNav />);
    expect(link(out, "/equipment?scope=all&no_holder=1")).toBeUndefined();
    expect(link(out, "/equipment/settings")).toBeUndefined();
    expect(out).toContain(">Skenovat<");
  });

  it("aktivní sekce a položka mají aria-current=page (Přehled vs. Skladem)", () => {
    let out = html(<EquipmentModuleNav canAdmin />);
    expect(isCurrent(out, "/equipment")).toBe(true);
    expect(isCurrent(out, "/equipment?scope=all&no_holder=1")).toBe(false);

    nav.query = "scope=all&no_holder=1";
    out = html(<EquipmentModuleNav canAdmin />);
    expect(isCurrent(out, "/equipment?scope=all&no_holder=1")).toBe(true);
    // odkaz sekce Evidence míří na /equipment a je aktivní; položka Přehled v podnavigaci ne
    const current = out.match(/<a[^>]*aria-current="page"[^>]*>[^<]*/g) ?? [];
    expect(current.some((a) => a.endsWith(">Evidence"))).toBe(true);
    expect(current.some((a) => a.endsWith(">Přehled"))).toBe(false);
  });

  it("Inventarizace: aktivní sekce Inventura a její podnavigace (canManageRegister)", () => {
    nav.pathname = "/equipment/inventarizace/4";
    const out = html(<EquipmentModuleNav canManageRegister />);
    expect(isCurrent(out, "/equipment/inventarizace")).toBe(true);
    expect(isCurrent(out, "/equipment/inventura")).toBe(true); // odkaz sekce
    expect(link(out, "/equipment/inventura")).toBeDefined();
  });

  it("Požadavky jen s canSeeRequests (výchozí false)", () => {
    expect(link(html(<EquipmentModuleNav canAdmin canManageRegister />), "/equipment?tab=requests")).toBeUndefined();
    nav.pathname = "/equipment/presun";
    expect(link(html(<EquipmentModuleNav />), "/equipment?tab=requests")).toBeUndefined();
    expect(link(html(<EquipmentModuleNav canSeeRequests />), "/equipment?tab=requests")).toBeDefined();
  });

  it("Nastavení: ikona s aria-label i title (tooltip)", () => {
    const settings = link(html(<EquipmentModuleNav canAdmin />), "/equipment/settings")!;
    expect(settings).toContain('aria-label="Nastavení modulu"');
    expect(settings).toContain('title="Nastavení"');
  });

  it("Požadavky: aktivní sekce Pohyby s podnavigací Přesun / Požadavky", () => {
    nav.query = "tab=requests";
    const out = html(<EquipmentModuleNav canSeeRequests />);
    expect(isCurrent(out, "/equipment?tab=requests")).toBe(true);
    expect(link(out, "/equipment/presun")).toBeDefined();
    expect(out.match(/<a[^>]*aria-current="page"[^>]*>Přehled/)).toBeNull();
  });

  it("Skenovat a Nastavení zvýrazní vlastní tlačítko", () => {
    nav.pathname = "/equipment/scan";
    expect(isCurrent(html(<EquipmentModuleNav />), "/equipment/scan")).toBe(true);
    nav.pathname = "/equipment/settings/labels";
    expect(isCurrent(html(<EquipmentModuleNav canAdmin />), "/equipment/settings")).toBe(true);
  });

  it("na stránkách protokolů se navigace nevykreslí (jako dnes)", () => {
    nav.pathname = "/equipment/protokol/predani";
    expect(html(<EquipmentModuleNav canAdmin canManageRegister />)).toBe("");
  });

  it("celá navigace se netiskne (print:hidden na obalu)", () => {
    const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
    expect(classLists(out)[0]).toMatch(/(^|\s)print:hidden(\s|$)/);
  });

  describe("úzký displej pod sm (R25): dva řádky, posuvné sekce i podnavigace", () => {
    const TOP_BAR = /<div class="[^"]*border-b[^"]*">/;
    const SECTIONS = /<nav aria-label="Navigace modulu Majetek"[^>]*>/;
    const TITLE = /<span class="[^"]*">Majetek<\/span>/;
    const SUBNAV = /<nav aria-label="Evidence"[^>]*>/;

    it("Skenovat je ikonové tlačítko s aria-label a title, text je vidět až od sm", () => {
      const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
      const scan = link(out, "/equipment/scan")!;
      expect(scan).toContain('aria-label="Skenovat"');
      expect(scan).toContain('title="Skenovat"');
      const scanClasses = tokens(scan.match(/\sclass="([^"]*)"/)![1]);
      // Vstup do terénu: na telefonu dotykový cíl 44 × 44 px, od sm beze změny (h-9 z velikosti md, šířka podle textu).
      expect(scanClasses).toEqual(expect.arrayContaining(["max-sm:h-11", "max-sm:w-11", "max-sm:px-0", "h-9", "px-4"]));
      expect(scanClasses).not.toContain("max-sm:w-9");
      expect(scanClasses.filter((c) => /^(w|h)-/.test(c))).toEqual(["h-9"]);
      // text tlačítka se pod sm skryje (název dává aria-label), ikona zůstane
      expect(out).toContain('<span class="max-sm:hidden">Skenovat</span>');
      // Nastavení zůstává ikonou vedle Skenovat (stejný řádek s názvem modulu)
      expect(link(out, "/equipment/settings")).toContain('title="Nastavení"');
    });

    it("řádek 1: „Majetek“ vlevo roztažený, akce vpravo; řádek 2: sekce na celou šířku", () => {
      const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
      expect(tokens(classOf(out, TITLE))).toEqual(expect.arrayContaining(["max-sm:flex-1", "max-sm:border-r-0"]));
      const sections = tokens(classOf(out, SECTIONS));
      expect(sections).toEqual(expect.arrayContaining(["max-sm:order-last", "max-sm:basis-full"]));
      // sekce jsou v DOM před akcemi (pořadí od sm), pod sm je order-last přesune do druhého řádku
      expect(out.indexOf('aria-label="Navigace modulu Majetek"')).toBeLessThan(out.indexOf('href="/equipment/scan"'));
    });

    it("sekce: jeden vodorovně posuvný řádek bez zalamování, fokus nepořezaný (p-1 vyrovnané -m-1)", () => {
      const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
      const sections = tokens(classOf(out, SECTIONS));
      expect(sections).toEqual(expect.arrayContaining(["flex", "overflow-x-auto", "p-1", "-m-1"]));
      expect(sections.some((t) => t.endsWith("flex-wrap"))).toBe(false);
      for (const href of ["/equipment", "/equipment/presun", "/equipment/inventura", "/equipment/reporty"]) {
        const a = out.match(new RegExp(`<a[^>]*href="${href}"[^>]*>(Evidence|Pohyby|Inventura|Reporty)<`))?.[0];
        expect(a, href).toBeDefined();
        expect(a, href).toContain("whitespace-nowrap");
      }
    });

    it("podnavigace: pod sm vodorovně posuvná bez zalamování, s místem pro fokus", () => {
      const sub = tokens(classOf(html(<EquipmentModuleNav canAdmin canManageRegister />), SUBNAV));
      expect(sub).toEqual(
        expect.arrayContaining(["max-sm:flex-nowrap", "max-sm:overflow-x-auto", "max-sm:-m-1", "max-sm:p-1"]),
      );
    });

    it("od sm výše beze změny: třídy bez max-sm: jsou stejné jako v jedné liště před úpravou", () => {
      const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
      expect(fromSm(classOf(out, TOP_BAR))).toEqual(
        tokens("flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-[color:var(--mj-line)]").sort(),
      );
      expect(fromSm(classOf(out, SECTIONS))).toEqual(tokens("-m-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1").sort());
      expect(fromSm(classOf(out, TITLE))).toEqual(
        tokens(
          "border-r border-[color:var(--mj-line)] pr-6 [font-family:var(--mj-font-heading)] text-[17px] leading-[56px] font-extrabold lining-nums text-[var(--mj-ink)]",
        ).sort(),
      );
      expect(fromSm(link(out, "/equipment/scan")!.match(/\sclass="([^"]*)"/)![1])).toEqual(
        tokens(buttonClasses({ variant: "secondary" })).sort(),
      );
      expect(fromSm(classOf(out, SUBNAV))).toEqual(tokens("flex flex-wrap gap-1").sort());
    });

    it("bez oprávnění správce: na úzkém displeji nezmizí žádný odkaz (Skenovat zůstává)", () => {
      const out = html(<EquipmentModuleNav />);
      for (const href of ["/equipment", "/equipment/rooms", "/equipment/plan", "/equipment/prirazeni", "/equipment/scan"]) {
        expect(link(out, href), href).toBeDefined();
      }
    });
  });

  describe("aktivní odkaz se při načtení posune do viditelné oblasti", () => {
    /** Falešný prvek: vodorovná poloha odkazu a jeho posuvného řádku (getBoundingClientRect). */
    const fakeLink = (left: number, right: number, calls: unknown[]) => ({
      parentElement: { getBoundingClientRect: () => ({ left: 0, right: 100 }) },
      getBoundingClientRect: () => ({ left, right }),
      scrollIntoView: (opts: unknown) => calls.push(opts),
    });

    it("scrollActiveNavIntoView posune jen oříznutý aktivní odkaz v <nav>, s block/inline nearest", () => {
      const calls: unknown[] = [];
      const selectors: string[] = [];
      const visible = fakeLink(10, 90, calls);
      const clipped = fakeLink(80, 140, calls);
      const root = {
        querySelectorAll: (sel: string) => {
          selectors.push(sel);
          return [visible, clipped];
        },
      };
      scrollActiveNavIntoView(root as unknown as ParentNode);
      expect(selectors).toEqual(['nav a[aria-current="page"]']);
      expect(calls).toEqual([{ block: "nearest", inline: "nearest" }]);
      expect(() => scrollActiveNavIntoView(null)).not.toThrow();
    });

    it("celý viditelný odkaz (od sm výše vždy) se neposouvá, takže se nehne ani stránka svisle", () => {
      const calls: unknown[] = [];
      const root = { querySelectorAll: () => [fakeLink(0, 100, calls), fakeLink(20, 60, calls)] };
      scrollActiveNavIntoView(root as unknown as ParentNode);
      expect(calls).toEqual([]);
    });

    it("volá se jen při mountu (useEffect s prázdnými závislostmi), ne při každém renderu", () => {
      const src = readFileSync(path.join(__dirname, "EquipmentModuleNav.tsx"), "utf8");
      expect(src).toMatch(/useEffect\(\(\) => \{\s*scrollActiveNavIntoView\(rootRef\.current\);?\s*\}, \[\]\);/);
      expect(src.match(/scrollActiveNavIntoView\(/g)).toHaveLength(2); // definice + jediné volání v efektu
    });
  });

  it("vzhled jen přes tokeny: žádné dark:, vlastní fokus, stín ani paleta Tailwindu", () => {
    const out = html(<EquipmentModuleNav canAdmin canManageRegister />);
    for (const cls of classLists(out)) {
      expect(cls, cls).not.toMatch(/(^|\s)dark:/);
      expect(cls, cls).not.toMatch(/focus:ring|outline-none|shadow/);
      expect(cls, cls).not.toMatch(/(^|\s|:)(bg|text|border)-(red|gray|blue)-\d/);
    }
  });
});

describe("EquipmentDialog", () => {
  const dialog = (props: Partial<Parameters<typeof EquipmentDialog>[0]> = {}) =>
    html(
      <EquipmentDialog open title="Smazat položku?" confirmLabel="Smazat" onConfirm={() => {}} onCancel={() => {}} {...props}>
        Akce je nevratná.
      </EquipmentDialog>,
    );

  it("karta 8 px s linkou, povrch a text z tokenů, stín --mj-shadow-pop", () => {
    const tag = dialog().match(/<dialog[^>]*>/)![0];
    expect(tag).toContain("var(--mj-radius-lg)");
    expect(tag).toContain("var(--mj-line)");
    expect(tag).toContain("var(--mj-surface-raised)");
    expect(tag).toContain("var(--mj-ink)");
    expect(tag).toContain("var(--mj-shadow-pop)");
    expect(tag).toMatch(/aria-labelledby="[^"]+"/);
  });

  it("backdrop má pevnou rgba (::backdrop nemusí dědit proměnné)", () => {
    const tag = dialog().match(/<dialog[^>]*>/)![0];
    expect(tag).toMatch(/backdrop:bg-\[rgba\(/);
  });

  it("tlačítka sady: Zrušit sekundární, potvrzení primární (hlavní akce)", () => {
    const out = dialog();
    const buttons = out.match(/<button[^>]*>[^<]*<\/button>/g)!;
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain(">Zrušit<");
    expect(buttons[0]).toContain("var(--mj-line-strong)");
    expect(buttons[1]).toContain(">Smazat<");
    expect(buttons[1]).toContain("var(--mj-action");
  });

  it("destructive: výstražná ikona v barvě --mj-danger a potvrzení ve variantě danger", () => {
    const out = dialog({ destructive: true });
    expect(out).toMatch(/<svg[^>]*var\(--mj-danger\)/);
    const confirm = out.match(/<button[^>]*>Smazat<\/button>/)![0];
    expect(confirm).toContain("var(--mj-danger)");
    expect(confirm).not.toContain("--mj-action");
  });

  it("busy: tlačítka zakázaná, potvrzení hlásí Pracuji… a aria-busy", () => {
    const out = dialog({ busy: true });
    const confirm = out.match(/<button[^>]*>Pracuji…<\/button>/)![0];
    expect(confirm).toContain("disabled");
    expect(confirm).toContain('aria-busy="true"');
    expect(out.match(/<button[^>]*>Zrušit<\/button>/)![0]).toContain("disabled");
  });

  it("bez confirmLabel nebo onConfirm zůstane jen zavírací tlačítko s vlastním textem", () => {
    const out = html(
      <EquipmentDialog open title="Nelze" cancelLabel="Zavřít" onCancel={() => {}}>
        Důvod
      </EquipmentDialog>,
    );
    const buttons = out.match(/<button[^>]*>[^<]*<\/button>/g)!;
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain(">Zavřít<");
  });

  it("vzhled jen přes tokeny: žádné dark:, vlastní fokus ani paleta Tailwindu", () => {
    for (const cls of classLists(dialog({ destructive: true }))) {
      expect(cls, cls).not.toMatch(/(^|\s)dark:/);
      expect(cls, cls).not.toMatch(/focus:ring|outline-none/);
      expect(cls, cls).not.toMatch(/(^|\s|:)(bg|text|border)-(primary|card|muted|border|destructive)(\s|$|\/)/);
    }
  });
});
