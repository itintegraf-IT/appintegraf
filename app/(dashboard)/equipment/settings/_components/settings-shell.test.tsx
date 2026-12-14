import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SettingsShell } from "./SettingsShell";
import { SETTINGS_NAV_GROUPS, SETTINGS_NAV_ITEMS } from "./settings-nav";

/**
 * Levé menu Nastavení (Task 15, artboard Nastaveni).
 *
 * Položky menu jsou přesně karty dnešního rozcestníku `settings/page.tsx` (BASE f793949) ve stejném pořadí,
 * se stejnými cíli, názvy a popisy. Skrytý Fond QR (`settings/qr-pool`) rozcestník neměl, menu ho také nemá.
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Karty rozcestníku na BASE f793949 (`git show f793949:app/(dashboard)/equipment/settings/page.tsx`). */
const BASE_HUB = [
  {
    href: "/equipment/settings/prevzeti",
    title: "Převzetí stavu",
    hint: "Převzetí stavu majetku z účetní evidence a inventury (náhled → provedení)",
  },
  { href: "/equipment/settings/data-prep", title: "Příprava dat", hint: "Místnosti a držitelé z původní evidence — náhled a provedení" },
  { href: "/equipment/import", title: "Import z Excelu", hint: "Hromadné zavedení majetku jako nezařazeného" },
  {
    href: "/equipment/settings/ceny",
    title: "Ceny z ABRA Gen",
    hint: "Pořizovací ceny a data pořízení z exportu Gen — náhled a zápis vybraných",
  },
  { href: "/equipment/settings/categories", title: "Skupiny majetku", hint: "Přidání, úprava a mazání skupin a zodpovědných uživatelů" },
  { href: "/equipment/settings/access", title: "Přístupy", hint: "Přiřazení skupin majetku uživatelům (čtení)" },
  { href: "/equipment/settings/numbering", title: "Inventární čísla", hint: "Číselná řada drobného majetku (navazuje na ABRA Gen)" },
  { href: "/equipment/settings/labels", title: "Štítky / mřížka A4", hint: "Rozložení QR štítků na arch (majetek i místnosti)" },
  {
    href: "/equipment/settings/notifications",
    title: "Notifikace pohybů",
    hint: "Další příjemci vedle držitele a účtárny (oddělení Účetnictví)",
  },
];

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** Odkazy menu nastavení (jen uvnitř `<nav aria-label="Nastavení majetku">`). */
function menuLinks(markup: string) {
  const nav = markup.match(/<nav[^>]*aria-label="Nastavení majetku"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
  return [...nav.matchAll(/(<a\s[^>]*>)([\s\S]*?)<\/a>/g)].map(([, open, inner]) => ({
    href: attr(open, "href"),
    label: inner.replace(/<[^>]+>/g, "").trim(),
    current: attr(open, "aria-current") ?? null,
  }));
}

describe("data menu Nastavení", () => {
  it("přesně karty dnešního rozcestníku: pořadí, cíle, názvy a popisy", () => {
    expect(SETTINGS_NAV_ITEMS.map(({ href, title, hint }) => ({ href, title, hint }))).toEqual(BASE_HUB);
  });

  it("skupiny podle artboardu Nastaveni a bez Fondu QR", () => {
    expect(SETTINGS_NAV_GROUPS.map((g) => [g.label, g.items.map((i) => i.title)])).toEqual([
      ["Převzetí a data", ["Převzetí stavu", "Příprava dat", "Import z Excelu", "Ceny z ABRA Gen"]],
      ["Číselníky a přístupy", ["Skupiny majetku", "Přístupy", "Inventární čísla"]],
      ["Tisk a upozornění", ["Štítky / mřížka A4", "Notifikace pohybů"]],
    ]);
    expect(SETTINGS_NAV_ITEMS.some((i) => i.href.includes("qr-pool"))).toBe(false);
  });
});

describe("SettingsShell", () => {
  it("menu obsahuje přesně odkazy rozcestníku a aktivní položka má aria-current=page", () => {
    const out = html(
      <SettingsShell active="/equipment/settings/numbering" canAdmin>
        <p>obsah</p>
      </SettingsShell>,
    );
    const links = menuLinks(out);
    expect(links.map(({ href, label }) => ({ href, label }))).toEqual(BASE_HUB.map(({ href, title }) => ({ href, label: title })));
    expect(links.filter((l) => l.current !== null)).toEqual([
      { href: "/equipment/settings/numbering", label: "Inventární čísla", current: "page" },
    ]);
    expect(out).toContain("<p>obsah</p>");
  });

  it("aktivní Import z Excelu (mimo cestu /settings) i bez aktivní položky (rozcestník, Fond QR)", () => {
    const importLinks = menuLinks(html(<SettingsShell active="/equipment/import" canAdmin>x</SettingsShell>));
    expect(importLinks.filter((l) => l.current === "page").map((l) => l.href)).toEqual(["/equipment/import"]);
    for (const active of ["/equipment/settings", "/equipment/settings/qr-pool"]) {
      const links = menuLinks(html(<SettingsShell active={active} canAdmin>x</SettingsShell>));
      expect(links).toHaveLength(9);
      expect(links.every((l) => l.current === null)).toBe(true);
    }
  });

  it("názvy skupin jsou jen popisky (ne odkazy) a menu nemá vlastní nadpis úrovně h1", () => {
    const out = html(<SettingsShell active="/equipment/settings/access" canAdmin>x</SettingsShell>);
    for (const g of ["Převzetí a data", "Číselníky a přístupy", "Tisk a upozornění"]) expect(out).toContain(g);
    expect(out).not.toMatch(/<h1/);
  });

  it("bez práva správce menu nevykreslí (jen obsah)", () => {
    const out = html(
      <SettingsShell active="/equipment/settings/access" canAdmin={false}>
        <p>obsah</p>
      </SettingsShell>,
    );
    expect(menuLinks(out)).toEqual([]);
    expect(out).toContain("<p>obsah</p>");
  });
});
