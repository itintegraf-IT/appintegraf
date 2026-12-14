import { createHash } from "crypto";
import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Obrazovky protokolů (`/equipment/protokol/predani`, `/vraceni`, `/presun-mistnosti`) v novém vzhledu (Task 13).
 *
 * Mění se jen lišta nad listem (vzor „Protokol (lišta)“): Zpět + Tisknout jako jediná primární akce.
 * Tištěný list `.equipment-protocol-print` zůstává beze změny: test hlídá, že lišta stojí mimo list,
 * že zdroj listu je shodný s výchozím commitem (otisky níže) a že se lišta netiskne.
 * Stránky jsou async server komponenty: data a oprávnění jsou podvržené, strom se renderuje přes
 * renderToStaticMarkup (bez efektů, automatický tisk se tedy nespustí).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/equipment/protokol/predani",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const state = vi.hoisted(() => ({ canRead: true }));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "7" } }) }));
vi.mock("@/lib/auth-utils", () => ({ hasModuleAccess: async () => state.canRead }));
vi.mock("@/lib/equipment/access", () => ({ canReadEquipment: async () => state.canRead }));
vi.mock("@/lib/equipment-protocol-data", () => ({
  getAssignmentProtocolById: async (id: number) =>
    id === 3
      ? {
          assignmentId: 3,
          assigned_at: new Date("2026-11-18T08:00:00Z"),
          returned_at: null,
          notes: null,
          user: { first_name: "Jana", last_name: "Testová", position: "Účetní", department_name: "Ekonomika", email: "jana@example.test" },
          equipment: {
            id: 41,
            name: "Notebook testovací",
            brand: "Značka",
            model: "X1",
            serial_number: "SN-1",
            purchase_date: new Date("2025-01-10T00:00:00Z"),
            purchase_price: 25000,
          },
        }
      : null,
}));
vi.mock("@/lib/equipment/room-transfer-protocol-data", () => ({
  getRoomTransferProtocolById: async (id: number) =>
    id === 55
      ? {
          id: 55,
          protocol_number: "PM-2026-0001",
          transferred_at: new Date("2026-11-18T08:00:00Z"),
          source: "presun",
          notes: null,
          users: { first_name: "Petr", last_name: "Zkušební" },
          room_from: { code: "R01", name: "Kancelář A" },
          room_to: { code: "R02", name: "Sklad B" },
          equipment_items: {
            id: 41,
            category_id: 3,
            name: "Notebook testovací",
            asset_tag: "100812",
            serial_number: "SN-1",
            purchase_price: 25000,
            equipment_categories: { name: "Výpočetní technika" },
          },
        }
      : null,
}));

import { findForbiddenClasses } from "../_theme/igis-classes";
import { buttonClasses } from "../_components/ui/Button";
import { PROTOCOL_PAPER_CLASS, ProtocolPaper } from "./ProtocolPaper";
import { ProtocolPrintBar } from "./ProtocolPrintBar";
import { ProtocolToolbar } from "./ProtocolToolbar";
import PrintPredaniPage from "./predani/page";
import PrintPresunMistnostiPage from "./presun-mistnosti/page";
import PrintVraceniPage from "./vraceni/page";

const html = (el: ReactElement) => renderToStaticMarkup(el);
const PROTOKOL_DIR = __dirname;

/** Třída primárního tlačítka sady (podle ní se počítají červené akce). */
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";
const SHEET_OPEN = '<div class="equipment-protocol-print';
/** Dotykový cíl tlačítek lišty na telefonu (terénní tok Přesun/Sken → „Tisk protokolu“ končí tady). */
const PHONE_TOUCH = "max-sm:h-11";

/** Hodnota atributu tak, jak ji vypíše renderToStaticMarkup (& → &amp;). */
const attr = (value: string) => value.replace(/&/g, "&amp;");

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** Rozdělí markup stránky na část před listem a list samotný. */
function splitAtSheet(markup: string): { before: string; sheet: string } {
  const at = markup.indexOf(SHEET_OPEN);
  expect(at, "stránka nemá list .equipment-protocol-print").toBeGreaterThan(-1);
  return { before: markup.slice(0, at), sheet: markup.slice(at) };
}

beforeEach(() => {
  state.canRead = true;
});

describe("ProtocolToolbar — lišta nad listem", () => {
  const out = html(<ProtocolToolbar backHref="/equipment/41" />);

  it("Zpět vede na kartu položky, Tisknout je tlačítko type=button", () => {
    expect(out).toMatch(/<a [^>]*href="\/equipment\/41"[^>]*>.*Zpět<\/a>/);
    expect(out).toMatch(/<button type="button"[^>]*>.*Tisknout<\/button>/);
  });

  it("Tisknout je jediná primární (červená) akce, Zpět je sekundární odkaz", () => {
    expect(count(out, PRIMARY_MARK)).toBe(1);
    expect(out).toContain(`class="${attr(buttonClasses({ variant: "primary" }, PHONE_TOUCH))}"`);
    expect(out).toContain(`class="${attr(buttonClasses({ variant: "secondary" }, PHONE_TOUCH))}"`);
  });

  it("na telefonu mají Zpět i Tisknout dotykový cíl 44 px (max-sm:h-11), na počítači výška md beze změny (R44)", () => {
    const targets = [...(out.match(/<a [^>]*>/g) ?? []), ...(out.match(/<button [^>]*>/g) ?? [])];
    expect(targets).toHaveLength(2);
    for (const t of targets) {
      const classes = (t.match(/\sclass="([^"]*)"/)?.[1] ?? "").split(/\s+/);
      expect(classes, t).toContain("max-sm:h-11");
      expect(classes, t).toContain(buttonClasses().split(/\s+/).find((c) => /^h-\d+$/.test(c)));
    }
  });

  it("netiskne se: no-print z protocol-print.css i print:hidden", () => {
    const wrapper = out.match(/^<div class="([^"]*)"/)?.[1] ?? "";
    expect(wrapper.split(/\s+/)).toEqual(expect.arrayContaining(["no-print", "print:hidden"]));
  });

  it("lícuje s papírem listu (826 px na střed), odsazení jen 8 px nad a pod (bez linky), bez hex a inline stylu", () => {
    expect(out).toContain("max-w-[826px]");
    const wrapper = (out.match(/^<div class="([^"]*)"/)?.[1] ?? "").split(/\s+/);
    expect(wrapper).toContain("py-2");
    expect(wrapper.filter((c) => /^(pt|pb|border)/.test(c))).toEqual([]);
    expect(out).toContain("mx-auto");
    expect(out).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(out).not.toContain("style=");
  });

  it("ikony jsou skryté pro čtečky, přístupný název nese text", () => {
    expect(count(out, 'aria-hidden="true"')).toBe(2);
  });
});

describe("ProtocolPaper — světlý papír pod listem jen na obrazovce (R43)", () => {
  const classes = PROTOCOL_PAPER_CLASS.split(/\s+/);
  const out = html(
    <ProtocolPaper>
      <div className="equipment-protocol-print">list</div>
    </ProtocolPaper>,
  );

  it("obalí list beze změny a nese značku data-protocol-paper", () => {
    expect(out).toBe(`<div data-protocol-paper="" class="${PROTOCOL_PAPER_CLASS}"><div class="equipment-protocol-print">list</div></div>`);
  });

  it("na obrazovce: bílý papír --mj-paper, světlé color-scheme, linka, rohy 8 px, okraj, šířka listu + okraje", () => {
    expect(classes).toEqual(
      expect.arrayContaining([
        "bg-[var(--mj-paper)]",
        "[color-scheme:light]",
        "border",
        "border-[color:var(--mj-line)]",
        "rounded-[var(--mj-radius-lg)]",
        "p-3",
        "mx-auto",
        "max-w-[826px]",
      ]),
    );
  });

  it("v tisku nic nekreslí: každou vlastnost vzhledu vynuluje print: varianta", () => {
    expect(classes).toEqual(
      expect.arrayContaining([
        "print:bg-transparent",
        "print:border-0",
        "print:rounded-none",
        "print:p-0",
        "print:m-0",
        "print:max-w-none",
      ]),
    );
    // Žádná jiná print: varianta (nic navíc do tisku nepřidává).
    expect(classes.filter((c) => c.startsWith("print:")).sort()).toEqual(
      ["print:bg-transparent", "print:border-0", "print:m-0", "print:max-w-none", "print:p-0", "print:rounded-none"].sort(),
    );
  });

  it("bez zakázaných tříd (barvy IGIS, dark:, focus:ring, hex) a bez inline stylu", () => {
    expect(findForbiddenClasses(`className="${PROTOCOL_PAPER_CLASS}"`)).toEqual([]);
    expect(out).not.toContain("style=");
  });
});

describe("ProtocolPrintBar — Personalistika beze změny", () => {
  it("vykreslí přesně stejný markup jako před redesignem (leží mimo obal Majetku, --mj-* tam nejsou)", () => {
    expect(html(<ProtocolPrintBar backHref="/personalistika" />)).toBe(
      '<div class="no-print mb-2"><button type="button" class="mb-2 cursor-pointer rounded border-0 px-4 py-2 text-xs text-white" style="background:#C41E3A">Tisknout</button><div><a class="text-sm text-gray-600 underline" href="/personalistika">Zpět</a></div></div>',
    );
  });
});

describe("stránky protokolů — lišta mimo list, list beze změny", () => {
  const pages: { name: string; render: () => Promise<ReactElement>; title: string; back: string }[] = [
    {
      name: "predani",
      render: () => PrintPredaniPage({ searchParams: Promise.resolve({ assignmentId: "3" }) }),
      title: "PŘEDÁVACÍ PROTOKOL",
      back: "/equipment/41",
    },
    {
      name: "vraceni",
      render: () => PrintVraceniPage({ searchParams: Promise.resolve({ assignmentId: "3" }) }),
      title: "PROTOKOL O VRÁCENÍ",
      back: "/equipment/41",
    },
    {
      name: "presun-mistnosti",
      render: () => PrintPresunMistnostiPage({ searchParams: Promise.resolve({ historyId: "55" }) }),
      title: "PROTOKOL O PŘESUNU MAJETKU",
      back: "/equipment/41",
    },
  ];

  for (const page of pages) {
    it(`${page.name}: lišta (Zpět, Tisknout) stojí před listem, list začíná hlavičkou a nemá ovládací prvky`, async () => {
      const { before, sheet } = splitAtSheet(html(await page.render()));
      expect(before).toContain(`href="${page.back}"`);
      expect(before).toContain("Tisknout");
      expect(before).toContain("no-print");
      expect(count(before + sheet, PRIMARY_MARK)).toBe(1);

      expect(sheet).toMatch(/^<div class="equipment-protocol-print mx-auto px-2 py-4"><div class="ep-header"><h1>/);
      // Papír R43: přímý rodič listu, lišta stojí před ním (ne na papíře), za listem se papír hned zavře.
      expect(before.endsWith(`<div data-protocol-paper="" class="${PROTOCOL_PAPER_CLASS}">`)).toBe(true);
      expect(before.indexOf("Tisknout")).toBeLessThan(before.indexOf("data-protocol-paper"));
      expect(count(before + sheet, "data-protocol-paper")).toBe(1);
      expect(sheet.endsWith("</div></div>")).toBe(true);
      expect(sheet).toContain(page.title);
      for (const control of ["<button", "<a ", "no-print", "Tisknout", "Zpět", "--mj-"]) {
        expect(sheet, `list obsahuje ${control}`).not.toContain(control);
      }
    });
  }

  it("bez oprávnění ke čtení stránka skončí 404 (beze změny)", async () => {
    state.canRead = false;
    await expect(pages[0].render()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(pages[2].render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("neznámé id skončí 404 (beze změny)", async () => {
    await expect(PrintPredaniPage({ searchParams: Promise.resolve({ assignmentId: "999" }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    await expect(PrintVraceniPage({ searchParams: Promise.resolve({ assignmentId: "abc" }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });
});

describe("zdroj tištěného listu je shodný s výchozím stavem", () => {
  /**
   * SHA-256 zdroje listu v každé stránce: od `<div className="equipment-protocol-print` po zavírací
   * `</ProtocolPaper>` (dřív po konec JSX před `</>`; v kole oprav R43 přibyl světlý papír kolem listu,
   * proto se posunula jen koncová značka výřezu — vyříznutý text i otisky jsou stejné). Hodnoty odpovídají zdroji listu v commitu 4300084 (před Taskem 13), z něhož ubyl jen
   * řádek `<ProtocolPrintBar …/>` (lišta s `no-print`, v tisku skrytá) a prázdný řádek za ním; lišta se
   * přesunula před list. Jakákoli jiná změna listu otisk rozbije.
   */
  const SHEET_SHA256: Record<string, string> = {
    "predani/page.tsx": "b20e9de546669ddc0467661e9615f9e3f482c7c3f863594066a501f3019bfb90",
    "vraceni/page.tsx": "23223f01fea1cbf5c7d2d1ba2cf39878ebb72e4a58ce81af33ae43930e831165",
    "presun-mistnosti/page.tsx": "9752a55425a41703d40b4d323a11eb749d5e875203ab99ce2a7e14500d3f1942",
  };

  function sheetSource(source: string): string {
    const start = source.indexOf('<div className="equipment-protocol-print');
    const end = source.lastIndexOf("\n      </ProtocolPaper>");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    return source.slice(start, end);
  }

  for (const [file, sha] of Object.entries(SHEET_SHA256)) {
    it(`${file}: otisk listu sedí, lišta je ProtocolToolbar mimo list`, () => {
      const source = readFileSync(path.join(PROTOKOL_DIR, file), "utf8");
      const sheet = sheetSource(source);
      expect(createHash("sha256").update(sheet).digest("hex")).toBe(sha);
      expect(sheet).not.toContain("ProtocolToolbar");
      expect(sheet).not.toContain("ProtocolPrintBar");
      expect(source).toContain('import { ProtocolToolbar } from "../ProtocolToolbar";');
      expect(source).not.toContain("ProtocolPrintBar");
      expect(source).toContain('import { ProtocolPaper } from "../ProtocolPaper";');
      // Pořadí: automatický tisk, lišta, papír a v něm přímo list (bez odsazení navíc, otisk by se změnil);
      // za listem se papír zavře a JSX končí.
      expect(source).toMatch(
        /<ProtocolAutoPrint \/>\n {6}<ProtocolToolbar backHref=\{[^\n]+\} \/>\n {6}<ProtocolPaper>\n {8}\{\/\*[^\n]*\*\/\}\n {6}<div className="equipment-protocol-print mx-auto px-2 py-4">/,
      );
      expect(source).toMatch(/\n {6}<\/div>\n {6}<\/ProtocolPaper>\n {4}<\/>\n {2}\);\n\}\n$/);
    });
  }
});
