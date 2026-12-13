import type { ComponentProps, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Místnosti (`/equipment/rooms`, `/equipment/rooms/[id]`) v novém vzhledu (Task 11 vlny 1).
 *
 * Klientské komponenty se renderují přes renderToStaticMarkup bez efektů (žádný fetch): seznam ve
 * výchozím stavu, akce řádku (`RoomRowActions`) a detail (`RoomDetailView`) s daty místnosti.
 * Kontrolují se zachované akce, cíle odkazů, texty, oprávnění a jediná primární (červená) akce.
 * Interakce testuje Playwright (e2e/majetek-ui.spec.ts).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/equipment/rooms/1",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: "1" }),
}));

import { RoomDetailView, type RoomDetail } from "./[id]/RoomDetailView";
import RoomDetailPage from "./[id]/page";
import { RoomRowActions } from "./RoomRowActions";
import RoomsClient, { RoomNameCell } from "./RoomsClient";

const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Třída primárního tlačítka sady (podle ní se počítají červené akce). */
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";
/** Markup obrazovky bez obsahu zavřených dialogů (plovoucí vrstvy mají vlastní hlavní akci). */
const screenOnly = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
const primaryCount = (markup: string) => screenOnly(markup).split(PRIMARY_MARK).length - 1;

/** Přístupné názvy tlačítek (aria-label nebo text) v pořadí výskytu. */
function buttonNames(markup: string): string[] {
  return [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => {
    const label = /aria-label="([^"]*)"/.exec(attrs)?.[1];
    return label ?? inner.replace(/<[^>]+>/g, "").trim();
  });
}

/** Atributy tlačítka, jehož obsah obsahuje daný text (`null`, když takové tlačítko není). */
function buttonAttrs(markup: string, text: string): string | null {
  for (const [, attrs, inner] of markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    if (inner.includes(text)) return attrs;
  }
  return null;
}

describe("seznam místností (RoomsClient)", () => {
  it("hlavička: nadpis, podtitul a odkazy Mřížka A4, Půdorys, Zpět se stejnými cíli", () => {
    const out = html(<RoomsClient canManageRegister />);
    expect(out).toContain(">Místnosti</h1>");
    expect(out).toContain("Evidence místností a QR štítky");
    expect(out).toMatch(/<a[^>]*href="\/equipment\/settings\/labels"[^>]*>[\s\S]*?Mřížka A4<\/a>/);
    expect(out).toMatch(/<a[^>]*href="\/equipment\/plan"[^>]*>[\s\S]*?Půdorys<\/a>/);
    expect(out).toMatch(/<a[^>]*href="\/equipment"[^>]*>[\s\S]*?Zpět<\/a>/);
  });

  it("formulář Nová místnost: pole s popisky, placeholder jen s příkladem kódu (R40), jediná primární akce Vytvořit + QR", () => {
    const out = html(<RoomsClient canManageRegister />);
    expect(out).toContain(">Nová místnost</h2>");
    for (const [id, label] of [
      ["room-name", "Název"],
      ["room-code", "Kód"],
      ["room-building", "Budova"],
      ["room-floor", "Patro"],
    ]) {
      expect(out).toContain(`<label for="${id}"`);
      expect(out).toMatch(new RegExp(`<label for="${id}"[^>]*>${label}`));
    }
    // Placeholder neopakuje viditelný popisek; zůstal jen příklad u Kódu.
    expect(out).toMatch(/<input[^>]*placeholder="např\. A-205"[^>]*id="room-code"/);
    for (const id of ["room-name", "room-building", "room-floor"]) {
      expect(out).toMatch(new RegExp(`<input(?![^>]*placeholder=)[^>]*id="${id}"`));
    }
    expect(out).toContain("Vytvořit + QR");
    expect(primaryCount(out)).toBe(1);
    expect(screenOnly(out)).not.toContain(">Zrušit<");
  });

  it("správce evidence: hledání, Jen bez štítku, Tisk štítků (sekundární, zakázané bez výběru) a Vybrat vše", () => {
    const out = html(<RoomsClient canManageRegister />);
    expect(out).toContain('placeholder="kód, název…"');
    expect(out).toContain("Jen bez štítku");
    expect(buttonAttrs(screenOnly(out), "Tisk štítků")).toContain('disabled=""');
    expect(buttonAttrs(screenOnly(out), "Tisk štítků")).not.toContain(PRIMARY_MARK);
    expect(out).toContain('aria-label="Vybrat vše"');
    expect(out).toMatch(/<td[^>]*colSpan="7"[^>]*>Zatím žádné místnosti\.<\/td>/);
    expect(out).toContain("Místností: <strong");
  });

  it("bez správy evidence: žádný hromadný tisk ani výběr řádků, prázdný stav přes 6 sloupců", () => {
    const out = html(<RoomsClient canManageRegister={false} />);
    expect(screenOnly(out)).not.toContain("Tisk štítků");
    expect(out).not.toContain('aria-label="Vybrat vše"');
    expect(out).toMatch(/<td[^>]*colSpan="6"[^>]*>Zatím žádné místnosti\.<\/td>/);
    expect(primaryCount(out)).toBe(1);
  });

  it("hlavička tabulky má všechny dnešní sloupce, Položek zarovnané vpravo", () => {
    const out = html(<RoomsClient canManageRegister />);
    const headers = [...out.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(([, inner]) => inner.replace(/<[^>]+>/g, "").trim());
    expect(headers).toEqual(["", "Kód", "Název", "Budova", "Položek", "Štítek", "Akce"]);
    expect(out).toMatch(/<th[^>]*class="[^"]*text-right tabular-nums[^"]*"[^>]*>Položek<\/th>/);
  });
});

describe("buňka Název (RoomNameCell)", () => {
  const LONG = "Velmi dlouhý název místnosti ".repeat(5).trim();
  const cell = (active: boolean) =>
    html(
      <table>
        <tbody>
          <tr>
            <RoomNameCell id={7} name={LONG} active={active} />
          </tr>
        </tbody>
      </table>,
    );

  it("zkracuje se jen odkaz s názvem, buňka sama ne; plný název v title buňky", () => {
    const out = cell(true);
    const td = /<td\b[^>]*>/.exec(out)?.[0] ?? "";
    expect(td).toContain(`title="${LONG}"`);
    expect(td).toContain("max-w-0");
    expect(td).not.toMatch(/class="[^"]*\btruncate\b/);
    expect(out).toMatch(/<a[^>]*class="[^"]*\btruncate\b[^"]*"[^>]*href="\/equipment\/rooms\/7"/);
    expect(out).not.toContain("neaktivní");
  });

  it("neaktivní místnost: štítek „neaktivní“ mimo zkracovaný odkaz a se shrink-0 (vidět i u dlouhého názvu)", () => {
    const out = cell(false);
    expect(out).toMatch(/<\/a><span[^>]*class="[^"]*\bshrink-0\b[^"]*"[^>]*>[\s\S]*?neaktivní/);
    expect(out).toMatch(/<div class="flex min-w-0 items-center gap-2">/);
  });
});

describe("akce řádku místnosti (RoomRowActions)", () => {
  const noop = () => undefined;
  const actions = (props: Partial<ComponentProps<typeof RoomRowActions>>) =>
    html(
      <RoomRowActions
        active
        itemCount={0}
        onPrintLabel={noop}
        onEdit={noop}
        onRemove={noop}
        onReactivate={noop}
        {...props}
      />,
    );

  it("aktivní prázdná místnost: Tisk štítku, Upravit, Smazat", () => {
    expect(buttonNames(actions({}))).toEqual(["Tisk štítku", "Upravit", "Smazat"]);
  });

  it("aktivní místnost s položkami: místo Smazat Deaktivovat", () => {
    expect(buttonNames(actions({ itemCount: 3 }))).toEqual(["Tisk štítku", "Upravit", "Deaktivovat"]);
  });

  it("neaktivní místnost: Obnovit místo mazání", () => {
    expect(buttonNames(actions({ active: false, itemCount: 3 }))).toEqual(["Tisk štítku", "Upravit", "Obnovit"]);
  });

  it("ikonová tlačítka mají title i aria-label a nejsou červená", () => {
    const out = actions({});
    expect(out).toContain('title="Upravit" aria-label="Upravit"');
    expect(primaryCount(out)).toBe(0);
  });
});

function baseRoom(overrides: Partial<RoomDetail> = {}): RoomDetail {
  return {
    id: 1,
    name: "Kancelář A",
    code: "R01",
    qr_code: "RM-R01",
    building: "Budova 1",
    floor: "1NP",
    label_printed_at: null,
    can_manage_register: true,
    items: [
      { id: 5, name: "Notebook testovací", asset_tag: "100812", equipment_categories: { name: "Výpočetní technika" } },
      { id: 6, name: "Židle", asset_tag: null, equipment_categories: { name: "Nábytek" } },
    ],
    ...overrides,
  };
}

function detail(props: Partial<ComponentProps<typeof RoomDetailView>> = {}) {
  const noop = () => undefined;
  return html(
    <RoomDetailView
      room={baseRoom()}
      rooms={[
        { id: 1, code: "R01", name: "Kancelář A" },
        { id: 2, code: "R02", name: "Sklad B" },
      ]}
      selected={[]}
      onToggle={noop}
      toRoom=""
      onToRoomChange={noop}
      onMove={noop}
      msg={null}
      onLabelChanged={noop}
      {...props}
    />,
  );
}

describe("detail místnosti (RoomDetailView)", () => {
  it("hlavička jako detail položky: Zpět na seznam místností, nadpis „kód – název“, budova a patro", () => {
    const out = detail();
    expect(out).toMatch(/<a[^>]*href="\/equipment\/rooms"[^>]*>[\s\S]*?Zpět<\/a>/);
    expect(out).toMatch(/<h1[^>]*>R01 – Kancelář A<\/h1>/);
    expect(out).toContain(">Budova 1, 1NP</p>");
    expect(out).toContain("Tisk štítku");
  });

  it("bez budovy a patra nevypíše prázdný řádek ani samotnou čárku", () => {
    const out = detail({ room: baseRoom({ building: null, floor: null }) });
    expect(out).toContain(">Místnost</p>");
    expect(out).not.toMatch(/>\s*,\s*<\/p>/);
  });

  it("kód a QR místnosti (EquipmentCodeBadge) a údaje v KeyValue", () => {
    const out = detail();
    expect(out).toContain("Kód místnosti");
    expect(out).toContain("RM-R01");
    expect(out).toContain("/api/equipment/qr?code=RM-R01&amp;type=rm");
    expect(out).toContain("Tento kód zadejte ručně při skenování, pokud nelze naskenovat QR.");
    for (const label of ["Kód", "Budova", "Patro", "Položek"]) expect(out).toContain(`>${label}</dt>`);
  });

  it("tabulka majetku: odkazy na karty položek, inv. č. nebo pomlčka, skupina, zaškrtávátko s názvem", () => {
    const out = detail();
    expect(out).toMatch(/<a[^>]*href="\/equipment\/5"[^>]*>Notebook testovací<\/a>/);
    expect(out).toMatch(/<a[^>]*href="\/equipment\/6"[^>]*>Židle<\/a>/);
    expect(out).toContain(">100812</td>");
    expect(out).toContain(">—</td>");
    expect(out).toContain("Výpočetní technika");
    expect(out).toContain('aria-label="Vybrat Notebook testovací"');
  });

  it("bez výběru žádná lišta přesunu a žádná červená akce", () => {
    const out = detail();
    expect(out).not.toContain("Přesunout vybrané");
    expect(primaryCount(out)).toBe(0);
  });

  it("s výběrem: Vybráno N, cílová místnost a Přesunout vybrané jako jediná primární akce (bez cíle zakázaná)", () => {
    const out = detail({ selected: [5] });
    expect(out).toMatch(/Vybráno: (<!-- -->)?1<\/span>/);
    expect(out).toContain('aria-label="Cílová místnost"');
    expect(buttonAttrs(out, "Přesunout vybrané")).toContain('disabled=""');
    expect(out).toContain('aria-selected="true"');
    expect(primaryCount(out)).toBe(1);
    expect(buttonAttrs(detail({ selected: [5], toRoom: "2" }), "Přesunout vybrané")).not.toContain('disabled=""');
  });

  it("hlášení přesunu: chyba jako alert, úspěch jako status", () => {
    expect(detail({ msg: { tone: "error", text: "Přesun se nepodařil." } })).toMatch(/role="alert"[^>]*>Přesun se nepodařil\./);
    expect(detail({ msg: { tone: "ok", text: "Přesunuto 2 položek." } })).toMatch(/role="status"[^>]*>Přesunuto 2 položek\./);
  });
});

describe("stránka detailu místnosti", () => {
  it("před načtením ukáže Načítání…", () => {
    expect(html(<RoomDetailPage />)).toContain("Načítání…");
  });
});
