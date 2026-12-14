import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Převzetí stavu a Ceny z ABRA Gen — charakterizační test obsahu (Task 15, vlna 3).
 *
 * Redesign mění jen vzhled. Test proto nekontroluje třídy, ale „význam“ markupu: viditelný text v pořadí,
 * odkazy (cíl + text), zaškrtávátka (popisek, zaškrtnutí, zakázání) a tlačítka (text, zakázání).
 * Očekávané hodnoty jsou zachycené na stavu PŘED redesignem (BASE f793949) a po přestavbě se nesmí změnit:
 * náhled, kontrolní součty, souhrn po akcích i úvodní obrazovka zůstávají beze změny textů a chování.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/equipment/settings/prevzeti",
  useSearchParams: () => new URLSearchParams(),
}));

import type { BaselinePlanRow, BaselineTotals } from "@/lib/equipment/baseline-import/types";
import type { BaselineCounts } from "@/lib/equipment/baseline-import/ui";

import PriceImportClient from "../ceny/PriceImportClient";
import { InfoGroup, PlanTable, TagList, type PreviewRow } from "../ceny/PriceImportPreview";
import BaselineImportClient from "./BaselineImportClient";
import { ActionSummaryTable, PlanRowsTable, TotalsTable } from "./BaselineImportPreview";

const html = (el: ReactElement) => renderToStaticMarkup(el);

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** Viditelný text (bez skrytých SVG) se sloučenými mezerami. */
function textOf(markup: string): string {
  return decode(
    markup
      .replace(/<svg[\s\S]*?<\/svg>/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const has = (tag: string, name: string) => new RegExp(`\\s${name}(=|\\s|>|/)`).test(tag);

/** Význam markupu: odkazy, zaškrtávátka a tlačítka v pořadí. */
function semantics(markup: string) {
  const links = [...markup.matchAll(/<a\s[^>]*>[\s\S]*?<\/a>/g)].map((m) => {
    const open = m[0].match(/<a\s[^>]*>/)![0];
    return `${decode(attr(open, "href") ?? "")} → ${textOf(m[0])}`;
  });
  const checkboxes = [...markup.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map(
    ([tag]) =>
      `${decode(attr(tag, "aria-label") ?? "")}${has(tag, "checked") ? " [x]" : " [ ]"}${has(tag, "disabled") ? " (zakázáno)" : ""}`,
  );
  const buttons = [...markup.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)].map((m) => {
    const open = m[0].match(/<button[^>]*>/)![0];
    return `${textOf(m[0])}${has(open, "disabled") ? " (zakázáno)" : ""}`;
  });
  return { links, checkboxes, buttons };
}

const counts = {
  doplnit: { apply: 12, unchanged: 3, conflict: 1, decide: 0 },
  umistit: { apply: 0, unchanged: 5, conflict: 0, decide: 0 },
  presunout: { apply: 0, unchanged: 0, conflict: 0, decide: 0 },
  kusy: { apply: 2, unchanged: 0, conflict: 0, decide: 1 },
  vyradit: { apply: 1, unchanged: 0, conflict: 2, decide: 0 },
  zalozit: { apply: 0, unchanged: 0, conflict: 0, decide: 0 },
  rozhodnout: { apply: 0, unchanged: 0, conflict: 0, decide: 4 },
} satisfies BaselineCounts;

const totals: BaselineTotals = {
  referenceCount: 1234,
  referenceValue: "1234567.5",
  afterCount: 1230,
  afterValue: "1200000",
  inventoryDifference: "-4500.25",
  unpricedNew: 3,
  outsidePackageCount: 7,
  outsidePackageValue: "15000",
};

function planRow(over: Partial<BaselinePlanRow>): BaselinePlanRow {
  return {
    rowNumber: 2,
    action: "doplnit",
    source: "zdroj",
    assetTag: null,
    name: null,
    category: null,
    quantity: null,
    oldQuantity: null,
    unitPrice: null,
    purchaseDate: null,
    inServiceDate: null,
    costCenter: null,
    glAccount: null,
    roomCode: null,
    document: null,
    supplier: null,
    reason: null,
    date: null,
    note: null,
    state: "conflict",
    itemId: null,
    changes: {},
    conflicts: [],
    roomId: null,
    moveKind: null,
    categoryId: null,
    ...over,
  };
}

describe("Převzetí stavu: souhrn po akcích (beze změny proti BASE)", () => {
  it("řádky jen akcí s počty, zaškrtnutí podle výběru, zakázání bez Provede se", () => {
    const out = html(
      <ActionSummaryTable counts={counts} selected={new Set(["doplnit", "vyradit"])} disabled={false} onToggle={() => undefined} />,
    );
    expect(textOf(out)).toBe(
      "Souhrn po akcích Provést Akce Provede se Beze změny Konflikt K rozhodnutí Celkem " +
        "Doplnění údajů 12 3 1 0 16 První umístění 0 5 0 0 5 Oprava kusů 2 0 0 1 3 Vyřazení 1 0 2 0 3 " +
        "K rozhodnutí 0 0 0 4 4 Celkem 15 8 3 5 31",
    );
    expect(semantics(out).checkboxes).toEqual([
      "Provést: Doplnění údajů [x]",
      "Provést: První umístění [ ] (zakázáno)",
      "Provést: Oprava kusů [ ]",
      "Provést: Vyřazení [x]",
      "Provést: K rozhodnutí [ ] (zakázáno)",
    ]);
  });

  it("disabled (probíhající zápis nebo inventura) zakáže všechna zaškrtávátka", () => {
    const out = html(
      <ActionSummaryTable counts={counts} selected={new Set(["doplnit"])} disabled onToggle={() => undefined} />,
    );
    expect(semantics(out).checkboxes.every((c) => c.endsWith("(zakázáno)"))).toBe(true);
  });

  it("prázdný soubor: hláška místo tabulky", () => {
    const empty = Object.fromEntries(
      Object.keys(counts).map((a) => [a, { apply: 0, unchanged: 0, conflict: 0, decide: 0 }]),
    ) as BaselineCounts;
    const out = html(<ActionSummaryTable counts={empty} selected={new Set()} disabled={false} onToggle={() => undefined} />);
    expect(textOf(out)).toBe("Soubor neobsahuje žádný řádek k převzetí.");
    expect(out).not.toContain("<table");
  });
});

describe("Převzetí stavu: kontrolní součty (beze změny proti BASE)", () => {
  it("náhled: pět řádků, počty a hodnoty v Kč", () => {
    expect(textOf(html(<TotalsTable totals={totals} />))).toBe(
      "Kontrolní součty Kontrolní součty Položek Hodnota " +
        "Referenční stav drobný majetek s cenou v balíčku (doplnění a založení) 1234 1 234 567,50 Kč " +
        "Po provedení aktivní drobný majetek v aplikaci po provedení všech řádků Provede se 1230 1 200 000,00 Kč " +
        "Rozdíl z inventury opravy kusů (k provedení i už provedené) × cena za kus — -4 500,25 Kč " +
        "Nové bez ceny zakládané položky bez ceny 3 — " +
        "Mimo balíček aktivní drobný majetek, o kterém balíček nemluví 7 15 000,00 Kč",
    );
  });

  it("po provedení: vlastní titulek a poznámky skutečného stavu", () => {
    expect(textOf(html(<TotalsTable totals={totals} caption="Kontrolní součty po provedení" afterApply />))).toBe(
      "Kontrolní součty po provedení Kontrolní součty po provedení Položek Hodnota " +
        "Referenční stav drobný majetek s cenou v balíčku (doplnění a založení) 1234 1 234 567,50 Kč " +
        "Po provedení aktivní drobný majetek v aplikaci teď — skutečný stav po zápisu 1230 1 200 000,00 Kč " +
        "Rozdíl z inventury zapsané opravy kusů × cena za kus — -4 500,25 Kč " +
        "Nové bez ceny zakládané položky bez ceny 3 — " +
        "Mimo balíček aktivní drobný majetek, o kterém balíček nemluví 7 15 000,00 Kč",
    );
  });
});

describe("Převzetí stavu: tabulka řádků (beze změny proti BASE)", () => {
  const rows = [
    planRow({ rowNumber: 5, assetTag: "100801", itemId: 42, name: "Monitor", action: "doplnit", conflicts: ["cena se liší", "datum se liší"] }),
    planRow({ rowNumber: 9, assetTag: "100802", name: "Židle", action: "presunout", reason: "  přesun do skladu " }),
    planRow({ rowNumber: 11, action: "rozhodnout", note: "projít s účtárnou" }),
  ];

  it("řádek, inv. číslo (odkaz jen se známou položkou), název, akce, důvod", () => {
    const out = html(<PlanRowsTable rows={rows} caption="Konflikty" />);
    expect(textOf(out)).toBe(
      "Konflikty Řádek Inv. číslo Název Akce Důvod " +
        "5 100801 Monitor Doplnění údajů cena se liší; datum se liší " +
        "9 100802 Židle Přesun přesun do skladu " +
        "11 — — K rozhodnutí projít s účtárnou",
    );
    expect(semantics(out).links).toEqual(["/equipment/42 → 100801"]);
  });

  it("nad limitem 1000 řádků: prvních 1000 a poznámka", () => {
    const many = Array.from({ length: 1003 }, (_, i) => planRow({ rowNumber: i + 2, action: "kusy" }));
    const out = html(<PlanRowsTable rows={many} caption="K rozhodnutí" />);
    expect(textOf(out)).toContain("Zobrazeno prvních 1000 z 1003 řádků. Ostatní najdete v souboru podle čísla řádku.");
    expect(out.match(/<tr/g)).toHaveLength(1001);
  });
});

describe("Převzetí stavu a Ceny: úvodní obrazovka (beze změny textů proti BASE)", () => {
  it("Převzetí stavu: nadpis, popis, Zpět, soubor, Vybrat soubor a zakázaný Náhled", () => {
    const out = html(<BaselineImportClient />);
    expect(textOf(out)).toBe(
      // Jediný přidaný text: drobečková cesta z artboardu Nastaveni (prostý text, ne odkaz).
      "Nastavení majetku / Převzetí stavu " +
      "Převzetí stavu Nahrajte balíček převzetí stavu majetku z účetní evidence a inventury (Excel, list Převzetí). " +
        "Náhled ukáže, co se u každé akce provede, co je beze změny, co je v konfliktu a co čeká na rozhodnutí. " +
        "Existující údaje v aplikaci se nepřepisují — doplňuje se jen prázdné. Provedou se jen akce, které zaškrtnete. " +
        "Opakované nahrání téhož balíčku nic nezdvojí. Zpět Soubor není vybraný Excel .xlsx, nejvýš 10 MB Vybrat soubor Náhled " +
        // zavřený potvrzovací dialog je v markupu také (text beze změny)
        "Provést vybrané řádky převzetí stavu (0)? Provedou se řádky ve stavu Provede se u těchto akcí: Zápis probíhá po dávkách " +
        "podle souboru ; u velkého balíčku může trvat i minuty. Položka, která se od náhledu změnila, se přeskočí. Když některá " +
        "dávka selže, předchozí zůstanou zapsané — opakované provedení nic nezdvojí. Zrušit Provést",
    );
    expect(semantics(out)).toEqual({
      links: ["/equipment/settings → Zpět"],
      checkboxes: [],
      buttons: ["Vybrat soubor", "Náhled (zakázáno)", "Zrušit", "Provést"],
    });
    const file = out.match(/<input[^>]*type="file"[^>]*>/)![0];
    expect(attr(file, "accept")).toBe(".xlsx");
    expect(attr(file, "data-testid")).toBe("baseline-import-file");
  });

  it("Ceny z ABRA Gen: nadpis, popis, Zpět, soubor, Vybrat soubor a zakázaný Náhled", () => {
    const out = html(<PriceImportClient />);
    expect(textOf(out)).toBe(
      // Jediný přidaný text: drobečková cesta z artboardu Nastaveni (prostý text, ne odkaz).
      "Nastavení majetku / Ceny z ABRA Gen " +
      "Ceny z ABRA Gen Nahrajte export evidence drobného majetku z ABRA Gen (Excel). Položky se spárují podle inventárního " +
        "čísla a doplní se pořizovací cena bez DPH a datum pořízení. Náhled ukáže, co se změní, zapíše se jen to, co vyberete. " +
        "Existující jinou cenu přepíšete jen vědomě. Import jde i během inventarizace — do soupisu se ceny propíšou při schválení. " +
        "Zpět Soubor není vybraný Excel .xlsx / .xls, nejvýš 10 MB Vybrat soubor Náhled " +
        "Zapsat ceny u 0 položek? Doplní se pořizovací cena a datum pořízení podle souboru . Změna se zapíše do záznamu změn " +
        "se starými i novými hodnotami. Přepíše se jen cena, kterou vidíte v náhledu: položka, které od náhledu někdo změnil " +
        "cenu nebo datum, se přeskočí a nic se u ní nezapíše. Zrušit Zapsat",
    );
    expect(semantics(out)).toEqual({
      links: ["/equipment/settings → Zpět"],
      checkboxes: [],
      buttons: ["Vybrat soubor", "Náhled (zakázáno)", "Zrušit", "Zapsat"],
    });
    const file = out.match(/<input[^>]*type="file"[^>]*>/)![0];
    expect(attr(file, "accept")).toBe(".xlsx,.xls");
    expect(attr(file, "data-testid")).toBe("price-import-file");
  });
});

describe("Ceny z ABRA Gen: tabulka k zápisu a skupiny (beze změny proti BASE)", () => {
  const rows: PreviewRow[] = [
    {
      itemId: 7,
      assetTag: "100801",
      itemName: "Notebook",
      oldPrice: null,
      newPrice: "25990",
      oldDate: null,
      newDate: "2026-03-05",
      conflict: false,
      overThreshold: false,
      rowNumber: 3,
    },
    {
      itemId: 8,
      assetTag: "100802",
      itemName: "Lis",
      oldPrice: "70000",
      newPrice: "95000.5",
      oldDate: "2025-01-02",
      newDate: "2025-01-02",
      conflict: true,
      overThreshold: true,
      rowNumber: 4,
    },
  ];

  it("sloupce, ceny, datum a upozornění; výběr řádků a výběr všech", () => {
    const out = html(
      <PlanTable rows={rows} checked={new Set([7])} disabled={false} onToggle={() => undefined} onToggleAll={() => undefined} caption="Spárováno" />,
    );
    expect(textOf(out)).toBe(
      "Spárováno Inv. č. Název Cena teď Cena z Gen Datum pořízení Upozornění " +
        "100801 Notebook — 25 990,00 Kč — → 5. 3. 2026 " +
        "100802 Lis 70 000,00 Kč 95 000,50 Kč 2. 1. 2025 Nad 80 000 Kč",
    );
    expect(semantics(out)).toEqual({
      links: ["/equipment/7 → 100801", "/equipment/8 → 100802"],
      checkboxes: ["Vybrat vše: Spárováno [ ]", "Zapsat cenu 100801 [x]", "Zapsat cenu 100802 [ ]"],
      buttons: [],
    });
  });

  it("InfoGroup: bez počtu nic, jinak sbalitelná skupina s poznámkou a počtem", () => {
    expect(html(<InfoGroup title="Nespárováno" count={0}>x</InfoGroup>)).toBe("");
    const out = html(
      <InfoGroup title="Nespárováno" count={2} note="inventární číslo v aplikaci není">
        <TagList tags={["100900", "100901"]} />
      </InfoGroup>,
    );
    expect(out).toMatch(/^<details/);
    expect(textOf(out)).toBe("Nespárováno · inventární číslo v aplikaci není 2 100900 100901");
  });
});
