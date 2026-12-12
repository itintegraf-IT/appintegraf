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
import { EquipmentModuleNav } from "./EquipmentModuleNav";

const html = (el: ReactElement) => renderToStaticMarkup(el);

const classLists = (markup: string) => [...markup.matchAll(/\sclass="([^"]*)"/g)].map((m) => m[1]);

/** Odkaz s daným href (s &amp; jako v markupu). */
function link(markup: string, href: string): string | undefined {
  const escaped = href.replace(/&/g, "&amp;").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return markup.match(new RegExp(`<a[^>]*href="${escaped}"[^>]*>`))?.[0];
}

const isCurrent = (markup: string, href: string) => link(markup, href)?.includes('aria-current="page"') ?? false;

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
