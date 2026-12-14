import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * /q/[code] (Task 12, kolo oprav R41): terénní obrazovka po naskenování QR mimo layout modulu.
 * Stránka je async server komponenta: přihlášení, Prisma, oprávnění a rozpoznání kódu jsou podvržené,
 * rozhodnutí `decideQrLanding` je skutečné. Kontroluje se markup hlášky a volby.
 */

const resolution = vi.hoisted(() => ({ current: { type: "wrong_kind" } as Record<string, unknown> }));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "1" } }) }));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: { findUnique: async () => ({ category_id: 1, name: "Vrtačka", asset_tag: "INV-1", qr_code: null }) },
    equipment_rooms: { findUnique: async () => ({ code: "A-1", name: "Sklad" }) },
  },
}));
vi.mock("@/lib/equipment/access", () => ({ canReadEquipment: async () => true }));
vi.mock("@/lib/equipment/scan-resolve", () => ({ resolveScanCode: async () => ({ resolution: resolution.current }) }));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(`redirect ${href}`);
  },
}));
vi.mock("@/app/(dashboard)/equipment/_theme/fonts", () => ({ majetekFontClass: "mj-fonts" }));

import QrLandingPage from "../../q/[code]/page";

const render = async () =>
  renderToStaticMarkup((await QrLandingPage({ params: Promise.resolve({ code: "SNIMEK-NEEXISTUJE" }) })) as ReactElement);
/** Obsah prvku s danou rolí (první výskyt, bez vnořených divů v obsahu hlášky). */
const regionOf = (markup: string, role: string) =>
  markup.match(new RegExp(`<div role="${role}"[^>]*>([\\s\\S]*?)</div></div>`))?.[1] ?? "";
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("/q/[code] — terénní obrazovka", () => {
  beforeEach(() => {
    resolution.current = { type: "wrong_kind" };
  });

  it("obal modulu s variantou terénu a třídou písem na jednom prvku", async () => {
    const out = await render();
    expect(out).toMatch(/^<div data-module="majetek" data-module-variant="teren" class="mj-fonts /);
    expect(out).toContain("data-terrain-stripe");
  });

  it("hlavička má přesně markup z BASE 6a25ab2 (R44: volby TerrainHeader pro inventuru ji nemění)", async () => {
    const out = await render();
    expect(out.match(/<header[\s\S]*?<\/header>/)?.[0]).toBe(
      "<header class=\"border-b border-[color:var(--mj-ink)] bg-[var(--mj-surface-raised)]\"><div aria-hidden=\"true\" data-terrain-stripe=\"\" class=\"h-1.5 bg-[var(--mj-primary)]\"></div><div class=\"flex min-h-14 items-center gap-1 py-1 px-4\"><h1 class=\"m-0 min-w-0 flex-1 text-[18px] leading-6 font-extrabold text-[var(--mj-ink)]\">Kód nebyl nalezen</h1></div></header>",
    );
  });

  it("hláška: h1 v hlavičce a živá oblast role=alert ohlásí nadpis i text (nadpis skrytě, R41)", async () => {
    const out = await render();
    expect(out).toMatch(/<h1[^>]*>Kód nebyl nalezen<\/h1>/);
    const alert = regionOf(out, "alert");
    expect(alert).toMatch(/<span class="sr-only">Kód nebyl nalezen: <\/span>/);
    expect(textOf(alert)).toBe(
      "! Kód nebyl nalezen: Štítek nepatří žádné položce ani místnosti v evidenci. Zkontrolujte, že je ze správné aplikace.",
    );
    expect(out).toContain('href="/equipment"');
    expect(textOf(out)).toContain("Přejít do Majetku");
  });

  it("informační hláška (štítek bez položky) je role=status s nadpisem i textem", async () => {
    resolution.current = { type: "qr_pool" };
    const out = await render();
    expect(out).not.toContain('role="alert"');
    expect(textOf(regionOf(out, "status"))).toContain("Štítek zatím není přiřazen: Tento kód ještě nepatří žádné položce v evidenci.");
  });

  it("volba položka / místnost: dva odkazy 48 px, text jako dřív", async () => {
    resolution.current = { type: "ambiguous", itemId: 7, roomId: 3 };
    const out = await render();
    expect(out).toMatch(/<h1[^>]*>Kód patří položce i místnosti<\/h1>/);
    expect(textOf(out)).toContain("Vyberte, co chcete otevřít.");
    expect(textOf(out)).toContain("Položka INV-1 — Vrtačka");
    expect(textOf(out)).toContain("Místnost A-1 — Sklad");
    expect(out).toContain('href="/equipment/7"');
    expect(out).toContain('href="/equipment/rooms/3"');
  });
});
