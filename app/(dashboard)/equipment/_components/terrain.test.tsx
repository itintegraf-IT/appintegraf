import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/equipment/scan",
  useSearchParams: () => new URLSearchParams(),
}));

import PresunPage from "../presun/page";
import EquipmentScanClient from "../scan/page";
import { MovementNotifyCheckbox } from "./MovementNotifyCheckbox";
import {
  TERRAIN_INPUT,
  TERRAIN_LINK,
  TERRAIN_LINK_BLOCK,
  TERRAIN_OUTLINE,
  TERRAIN_TEXTAREA,
  TerrainHeader,
  TerrainHeaderLink,
  TerrainStatus,
} from "./TerrainScreen";

/**
 * Terénní obrazovky (Task 12, paleta B): Sken a Přesun ve výchozím stavu (renderToStaticMarkup, bez DOM)
 * a stavební prvky TerrainScreen. Interakce (kamera, dialogy, výběr místnosti) testuje Playwright.
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);
const classesOf = (tag: string | undefined) => (tag ?? "").match(/\sclass="([^"]*)"/)?.[1].replace(/&amp;/g, "&").split(/\s+/) ?? [];
const tags = (markup: string, name: string): string[] => markup.match(new RegExp(`<${name}(\\s[^>]*)?>`, "g")) ?? [];
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/**
 * Výška třídy Tailwindu v px na každé šířce (h-11 = 44, h-12 = 48, min-h-11 = 44, h-auto = 0). Počítá se i varianta
 * „uvnitř terénu“ `[[data-module-variant=teren]_&]:h-11` (dialog), protože kořen stránky terén nese; `max-sm:` ne.
 */
const heightPx = (classes: string[]) =>
  Math.max(
    0,
    ...classes.map((c) => {
      const m = c.match(/^(?:\[\[data-module-variant=teren\]_&\]:)?(?:min-)?h-(\d+)$/);
      return m ? Number(m[1]) * 4 : 0;
    }),
  );

describe("TerrainHeader", () => {
  it("má červený proužek značky, nadpis h1 a zpět jako ikonu 44 × 44 s přístupným názvem", () => {
    const out = html(<TerrainHeader backHref="/equipment" title="Přesun majetku" />);
    const stripe = tags(out, "div").find((t) => t.includes("data-terrain-stripe"))!;
    expect(stripe).toContain('aria-hidden="true"');
    expect(classesOf(stripe)).toEqual(expect.arrayContaining(["h-1.5", "bg-[var(--mj-primary)]"]));
    expect(out).toMatch(/<h1[^>]*>Přesun majetku<\/h1>/);
    const back = tags(out, "a")[0];
    expect(back).toContain('href="/equipment"');
    expect(back).toContain('aria-label="Zpět"');
    expect(classesOf(back)).toEqual(expect.arrayContaining(["h-11", "w-11"]));
  });

  it("bez backHref nemá odkaz zpět (/q)", () => {
    expect(tags(html(<TerrainHeader title="Kód nebyl nalezen" />), "a")).toEqual([]);
  });

  it("odkaz v hlavičce je modrý s dotykovým cílem 44 px", () => {
    const a = tags(html(<TerrainHeaderLink href="/x">Nezařazené</TerrainHeaderLink>), "a")[0];
    expect(classesOf(a)).toEqual(expect.arrayContaining(["min-h-11", "text-[var(--mj-field-action)]"]));
  });
});

describe("TerrainStatus", () => {
  it("chyba má role=alert a linku --mj-danger, ostatní role=status", () => {
    const err = html(<TerrainStatus tone="error">Kód nenalezen.</TerrainStatus>);
    expect(err).toContain('role="alert"');
    expect(classesOf(tags(err, "div")[0])).toContain("border-[color:var(--mj-danger)]");
    const ok = html(<TerrainStatus tone="success">Umístěno</TerrainStatus>);
    expect(ok).toContain('role="status"');
    expect(classesOf(tags(ok, "div")[0])).toEqual(expect.arrayContaining(["border-2", "border-[color:var(--mj-success)]"]));
    expect(html(<TerrainStatus tone="info">i</TerrainStatus>)).toContain('role="status"');
  });

  it("role jde přepsat (warning na /q je alert jako dřív)", () => {
    expect(html(<TerrainStatus tone="warning" role="alert">x</TerrainStatus>)).toContain('role="alert"');
  });
});

describe("třídy terénu", () => {
  it("vstupy mají písmo 16 px (iOS při fokusu nepřibližuje) a vstup výšku 48 px", () => {
    expect(TERRAIN_INPUT.split(" ")).toEqual(expect.arrayContaining(["h-12", "text-[16px]"]));
    expect(TERRAIN_TEXTAREA.split(" ")).toContain("text-[16px]");
  });

  it("odkaz na vlastním řádku („Tisk protokolu“) má jedinou třídu zobrazení: flex (kolo oprav R41)", () => {
    const DISPLAY = /^(?:block|inline-block|inline|flex|inline-flex|grid|inline-grid|hidden|contents|table)$/;
    expect(TERRAIN_LINK_BLOCK.split(/\s+/).filter((c) => DISPLAY.test(c))).toEqual(["flex"]);
    expect(TERRAIN_LINK.split(/\s+/).filter((c) => DISPLAY.test(c))).toEqual(["inline-flex"]);
    // stránky berou hotovou třídu, žádné skládání šablonovým řetězcem (obě třídy zobrazení by zůstaly)
    for (const rel of ["../scan/page.tsx", "../presun/page.tsx"]) {
      const src = readFileSync(path.join(__dirname, rel), "utf8");
      expect(src, rel).toContain("<a href={status.protocolUrl} className={TERRAIN_LINK_BLOCK}>");
      expect(src, rel).not.toMatch(/\$\{TERRAIN_LINK\}/);
    }
  });

  it("vedlejší tlačítko je modře orámované, ne červené", () => {
    expect(TERRAIN_OUTLINE).toContain("--mj-field-action");
    expect(TERRAIN_OUTLINE).not.toContain("--mj-primary");
  });
});

describe("MovementNotifyCheckbox", () => {
  it("text, řádek 44 px a zaškrtávátko v barvě textu z --mj-* (bez tokenů IGIS)", () => {
    const out = html(<MovementNotifyCheckbox checked onChange={() => undefined} />);
    expect(textOf(out)).toContain("Poslat notifikaci držiteli a účtárně (aplikace + e-mail)");
    const label = tags(out, "label")[0];
    expect(classesOf(label)).toEqual(expect.arrayContaining(["min-h-11", "text-[var(--mj-ink)]"]));
    expect(label).not.toContain("text-foreground");
    const input = tags(out, "input")[0];
    expect(input).toContain('type="checkbox"');
    expect(input).toContain("checked");
    expect(classesOf(input)).toEqual(expect.arrayContaining(["h-5", "w-5", "accent-[var(--mj-ink)]"]));
  });
});

describe("terénní stránky ve výchozím stavu", () => {
  const scan = html(<EquipmentScanClient />);
  const presun = html(<PresunPage />);

  it.each([
    ["Sken", scan],
    ["Přesun", presun],
  ])("%s: kořen nese data-module-variant=\"teren\" a hlavičku s proužkem", (_name, out) => {
    expect(tags(out, "div")[0]).toContain('data-module-variant="teren"');
    expect(out).toContain("data-terrain-stripe");
  });

  it.each([
    ["Sken", scan],
    ["Přesun", presun],
  ])("%s: každý odkaz a tlačítko má dotykový cíl ≥ 44 px, vstupy písmo 16 px", (_name, out) => {
    const targets = [...tags(out, "a"), ...tags(out, "button")];
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) expect(heightPx(classesOf(t)), t).toBeGreaterThanOrEqual(44);
    const inputs = [...tags(out, "input"), ...tags(out, "textarea")].filter((t) => !/type="(hidden|checkbox)"/.test(t));
    expect(inputs.length).toBeGreaterThan(0);
    for (const t of inputs) expect(classesOf(t), t).toContain("text-[16px]");
  });

  it("Sken: texty, odkazy a pole jako dřív", () => {
    const text = textOf(scan);
    expect(scan).toMatch(/<h1[^>]*>Skenovat a spárovat<\/h1>/);
    expect(scan).toContain('href="/equipment?scope=all&amp;unassigned=1"');
    expect(text).toContain("Nezařazené");
    expect(tags(scan, "a").some((a) => a.includes('href="/equipment"') && a.includes('aria-label="Zpět"'))).toBe(true);
    expect(text).toContain("Nejdřív naskenujte QR místnosti, potom QR majetku.");
    expect(text).toContain("Ruční zadání kódu");
    const input = tags(scan, "input").find((t) => t.includes('id="scan-manual"'))!;
    expect(input).toContain('autoComplete="off"');
    expect(input).toContain('autoCapitalize="characters"');
    expect(scan).toMatch(/<label[^>]*for="scan-manual"/);
    const ok = tags(scan, "button").find((b) => b.includes('type="submit"'))!;
    expect(classesOf(ok)).toContain("bg-[var(--mj-action,var(--mj-primary))]");
    // kamera: kontejner náhledu s id, tmavá plocha z tokenu
    const camera = tags(scan, "div").find((d) => d.includes('id="equipment-qr-reader"'))!;
    expect(classesOf(camera)).toContain("bg-[var(--mj-ink)]");
  });

  it("Přesun: texty a pole jako dřív, Najít je jediná plná akce bez vybrané položky", () => {
    const text = textOf(presun);
    expect(presun).toMatch(/<h1[^>]*>Přesun majetku<\/h1>/);
    expect(tags(presun, "a").some((a) => a.includes('href="/equipment"') && a.includes('aria-label="Zpět"'))).toBe(true);
    expect(text).toContain("Inventární č. / kód");
    expect(presun).toMatch(/<label[^>]*for="presun-code"/);
    const submits = tags(presun, "button").filter((b) => b.includes('type="submit"'));
    expect(submits).toHaveLength(1);
    expect(text).toContain("Najít");
    expect(classesOf(submits[0])).toContain("bg-[var(--mj-action,var(--mj-primary))]");
  });
});
