import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/equipment/inventura",
  useSearchParams: () => new URLSearchParams(),
}));

import { findForbiddenClasses } from "../_theme/igis-classes";
import { InventuraClient, type CampaignInventoryItem } from "./InventuraClient";

/**
 * Stránka Inventura (Task 14, vzor Main): Moje inventury z probíhající inventarizace, starší inventury
 * (místnost / skupina / celá firma) a jejich založení. Výchozí stav (bez efektů) přes renderToStaticMarkup.
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);
const classesOf = (tag: string | undefined) =>
  (tag ?? "").match(/\sclass="([^"]*)"/)?.[1].replace(/&amp;/g, "&").split(/\s+/) ?? [];
const tags = (markup: string, name: string): string[] => markup.match(new RegExp(`<${name}(\\s[^>]*)?>`, "g")) ?? [];
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
function buttonWithText(markup: string, text: string): string | undefined {
  const re = /<button(\s[^>]*)?>([\s\S]*?)<\/button>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (textOf(m[2]).trim() === text) return `<button${m[1] ?? ""}>`;
  }
  return undefined;
}
/** Štítek sady (span s tečkou nebo ikonou a textem) s daným textem. */
function badgeWithText(markup: string, text: string): string | undefined {
  const re = /<span(\s[^>]*)>(?:<svg[\s\S]*?<\/svg>|<span[^>]*><\/span>)<span[^>]*>([^<]*)<\/span><\/span>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (m[2] === text) return `<span${m[1]}>`;
  }
  return undefined;
}
const PRIMARY_BG = "bg-[var(--mj-action,var(--mj-primary))]";

const MINE: CampaignInventoryItem[] = [
  { id: 41, categoryName: "Nábytek", campaignName: "Inventarizace 2026", status: "submitted", found: 3, expected: 5 },
  { id: 42, categoryName: "Výpočetní technika", campaignName: "Inventarizace 2026", status: "in_progress", found: 0, expected: 9 },
];

const page = (props: Partial<Parameters<typeof InventuraClient>[0]> = {}) =>
  html(
    <InventuraClient
      canManageRegister={false}
      canAdminister={false}
      campaignInventories={[]}
      activeCampaignName={null}
      {...props}
    />,
  );

describe("InventuraClient — hlavička a Moje inventury", () => {
  const out = page({ campaignInventories: MINE, activeCampaignName: "Inventarizace 2026", canManageRegister: true });

  it("nadpis, popis a Zpět na přehled", () => {
    expect(out).toMatch(/<h1[^>]*>Inventura<\/h1>/);
    expect(textOf(out)).toContain("Seznam položek místnosti nebo skupiny — každou naskenujte.");
    expect(tags(out, "a").some((a) => a.includes('href="/equipment"'))).toBe(true);
    expect(textOf(out)).toContain("Zpět");
  });

  it("Moje inventury: odkaz na terénní obrazovku skupiny, stav jako štítek, počty a název inventarizace", () => {
    expect(out).toMatch(/<h2[^>]*id="inv-mine-heading"[^>]*>Moje inventury<\/h2>/);
    for (const inv of MINE) expect(out).toContain(`href="/equipment/inventura/${inv.id}"`);
    const text = textOf(out);
    expect(text).toContain("Nábytek");
    expect(text).toContain("Odevzdána");
    expect(text).toContain("Nalezeno 3 / 5");
    expect(text).toContain("Inventarizace 2026");
    // stav jako štítek sady (varování pro odevzdanou)
    expect(classesOf(badgeWithText(out, "Odevzdána"))).toContain("bg-[var(--mj-warning-soft)]");
  });

  it("probíhající inventarizace: informační hlášení s textem jako dřív a formulář jen pro místnost", () => {
    expect(textOf(out)).toContain(
      "Probíhá inventarizace „Inventarizace 2026“ — inventury skupin se dělají v ní (Moje inventury výše). Inventuru skupiny ani celé firmy teď založit nejde, inventuru místnosti ano.",
    );
    expect(out).toContain("--mj-info-soft");
    expect(buttonWithText(out, "Spustit inventuru")).toBeDefined();
    expect(textOf(out)).toContain("Místnost");
  });

  it("v markupu není žádná zakázaná třída", () => {
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});

describe("InventuraClient — založení inventury", () => {
  it("bez inventarizace: název, rozsah, Spustit inventuru jako jediná hlavní akce (zakázaná bez výběru)", () => {
    const out = page();
    expect(out).toMatch(/<label[^>]*for="inv-name"[^>]*>Název inventury<\/label>/);
    expect(out).toMatch(/<label[^>]*for="inv-scope"[^>]*>Rozsah<\/label>/);
    const name = tags(out, "input").find((t) => t.includes('id="inv-name"'));
    expect(name).toContain('placeholder="např. Kancelář DTP – říjen"');
    expect(name).toMatch(/maxlength="200"/i);
    const start = buttonWithText(out, "Spustit inventuru");
    expect(classesOf(start)).toContain(PRIMARY_BG);
    expect(start).toContain("disabled");
    expect(out).toContain('aria-label="Skupina"');
    expect(findForbiddenClasses(out)).toEqual([]);
    const primaries = tags(out, "button").filter((b) => classesOf(b).includes(PRIMARY_BG) && !b.includes("data-dialog"));
    // Spustit inventuru + potvrzení v (zavřeném) dialogu Uzavřít inventuru je danger, ne primary
    expect(primaries).toHaveLength(1);
  });

  it("během inventarizace bez správy evidence se formulář nezobrazí", () => {
    const out = page({ activeCampaignName: "Inventarizace 2026" });
    expect(buttonWithText(out, "Spustit inventuru")).toBeUndefined();
    expect(textOf(out)).toContain("Inventuru skupiny ani celé firmy teď založit nejde.");
  });

  it("uzavírací dialog nevratné akce zůstává (zavřený)", () => {
    const out = page();
    expect(out).toContain("<dialog");
    expect(textOf(out)).toContain("Uzavřít inventuru");
  });
});
