import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Přehled evidence (`/equipment`) v novém vzhledu (Task 8 vlny 1).
 *
 * Vitest běží bez jsdom a Next.js: `next/navigation` je podvržené, komponenty se renderují přes
 * renderToStaticMarkup a kontrolují se značky a atributy. Interakce testuje Playwright.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/equipment",
  useSearchParams: () => new URLSearchParams(),
}));

import { formatEquipmentPrice } from "@/lib/equipment/format-price";

import { EquipmentListClient, type EquipmentListRow } from "../EquipmentListClient";
import { EquipmentTableActions } from "../EquipmentTableActions";
import { EquipmentCodeBadge } from "./EquipmentCodeBadge";
import { EquipmentFilterCombobox } from "./EquipmentFilterCombobox";
import { SKLADEM_HREF } from "./module-nav";
import { equipmentListPath, legacyOverviewTiles, resolveOverviewScope, tilesOutsideNav } from "./overview-links";
import { equipmentStatusTone, requestStatusTone } from "./status-tone";
import { Segmented } from "./ui/Segmented";
import { itemKey, Tabs } from "./ui/Tabs";

const html = (el: ReactElement) => renderToStaticMarkup(el);

function attrOf(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** Odkaz s daným href (s &amp; jako v markupu). */
function link(markup: string, href: string): string | undefined {
  const escaped = href.replace(/&/g, "&amp;").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return markup.match(new RegExp(`<a[^>]*href="${escaped}"[^>]*>`))?.[0];
}

describe("equipmentListPath (beze změny proti stavu před redesignem)", () => {
  it("skládá parametry ve stejném pořadí a bez prázdných", () => {
    expect(equipmentListPath({})).toBe("/equipment");
    expect(equipmentListPath({ tab: "requests" })).toBe("/equipment?tab=requests");
    expect(equipmentListPath({ scope: "all", noHolder: true })).toBe(SKLADEM_HREF);
    expect(
      equipmentListPath({ tab: "requests", scope: "all", sort: "nazev", dir: "asc", view: "cards", unassigned: true, labelMissing: true }),
    ).toBe("/equipment?tab=requests&scope=all&sort=nazev&dir=asc&view=cards&unassigned=1&label=missing");
  });
});

describe("dlaždice Přehledu (R33)", () => {
  const combos = [false, true].flatMap((registerManager) =>
    [false, true].flatMap((canAdmin) => [false, true].map((canSeeRequests) => ({ registerManager, canAdmin, canSeeRequests }))),
  );

  it("dnešní dlaždice: osm cílů se Skladem jen pro správce evidence", () => {
    expect(legacyOverviewTiles(true).map((t) => t.href)).toEqual([
      "/equipment/rooms",
      "/equipment/plan",
      "/equipment/scan",
      "/equipment/presun",
      "/equipment/inventura",
      "/equipment/prirazeni",
      SKLADEM_HREF,
      "/equipment/reporty",
    ]);
    expect(legacyOverviewTiles(false).map((t) => t.label)).not.toContain("Skladem");
  });

  it("zůstane jen Skladem, a to jen pro správce evidence bez práv administrátora modulu", () => {
    for (const p of combos) {
      const left = tilesOutsideNav(p).map((t) => t.href);
      if (p.registerManager && !p.canAdmin) expect(left, JSON.stringify(p)).toEqual([SKLADEM_HREF]);
      else expect(left, JSON.stringify(p)).toEqual([]);
    }
  });
});

describe("Tabs: linkCurrent pro záložky uvnitř stránky", () => {
  it("aktivní odkaz nese aria-current=true, ne page (page patří navigaci modulu)", () => {
    const out = html(
      <Tabs
        ariaLabel="Majetek"
        linkCurrent="true"
        items={[
          { href: SKLADEM_HREF, label: "Vybavení", active: true },
          { href: "/equipment?tab=requests", label: "Požadavky", active: false },
        ]}
      />,
    );
    expect(attrOf(link(out, SKLADEM_HREF)!, "aria-current")).toBe("true");
    expect(attrOf(link(out, "/equipment?tab=requests")!, "aria-current")).toBeUndefined();
    expect(out).not.toContain('aria-current="page"');
  });

  it("výchozí zůstává page", () => {
    const out = html(<Tabs ariaLabel="T" items={[{ href: "/a", label: "A", active: true }]} />);
    expect(attrOf(link(out, "/a")!, "aria-current")).toBe("page");
  });
});

describe("Segmented (rychlé filtry, Seznam / Karty)", () => {
  it("odkazy: role group, aktivní aria-current=true a neutrální (ne červené) zvýraznění", () => {
    const out = html(
      <Segmented
        ariaLabel="Rychlý filtr"
        items={[
          { href: "/equipment?scope=all", label: "Vše", active: false },
          { href: SKLADEM_HREF, label: "Nepřiřazené", active: true },
        ]}
      />,
    );
    expect(out).toMatch(/<div[^>]*role="group"[^>]*aria-label="Rychlý filtr"/);
    const active = link(out, SKLADEM_HREF)!;
    expect(attrOf(active, "aria-current")).toBe("true");
    expect(active).toContain("bg-[var(--mj-ink)]");
    expect(active).not.toMatch(/primary|danger|red/);
    expect(attrOf(link(out, "/equipment?scope=all")!, "aria-current")).toBeUndefined();
  });

  it("hodnoty: tlačítka s aria-pressed a type=button", () => {
    const out = html(
      <Segmented
        ariaLabel="Zobrazení"
        onSelect={() => undefined}
        items={[
          { value: "table", label: "Seznam", active: true },
          { value: "cards", label: "Karty", active: false },
        ]}
      />,
    );
    const buttons = [...out.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(buttons.map((b) => attrOf(b, "aria-pressed"))).toEqual(["true", "false"]);
    expect(buttons.every((b) => attrOf(b, "type") === "button")).toBe(true);
  });
});

describe("stavové tóny", () => {
  it("položka: přiřazeno info (i legacy), servis varování, ostatní neutrální", () => {
    expect(equipmentStatusTone("přiřazeno")).toBe("info");
    expect(equipmentStatusTone("p_i_azeno")).toBe("info");
    expect(equipmentStatusTone("servis")).toBe("warning");
    expect(equipmentStatusTone("skladem")).toBe("neutral");
    expect(equipmentStatusTone("vyřazeno")).toBe("neutral");
    expect(equipmentStatusTone(null)).toBe("neutral");
  });

  it("požadavek: každý stav má tón, neznámý neutrální", () => {
    expect(requestStatusTone("nov_")).toBe("warning");
    expect(requestStatusTone("zam_tnuto")).toBe("danger");
    expect(requestStatusTone("schv_leno")).toBe("success");
    expect(requestStatusTone("cokoli")).toBe("neutral");
  });
});

describe("EquipmentFilterCombobox: aktivní filtr je vidět", () => {
  const opts = [{ value: "Nářadí", label: "Nářadí" }];

  it("s vybranou hodnotou nese data-active a neutrální zvýraznění spouštěče", () => {
    const out = html(<EquipmentFilterCombobox options={opts} value="Nářadí" onChange={() => undefined} placeholder="Skupina…" />);
    const wrap = out.match(/<div[^>]*data-active="true"[^>]*>/)?.[0];
    expect(wrap).toBeDefined();
    expect(wrap).toContain("data-[active=true]:[&amp;_[role=combobox]]:border-[color:var(--mj-ink)]");
    expect(wrap).not.toMatch(/primary|danger|red/);
  });

  it("bez hodnoty („Vše“) data-active nemá", () => {
    const out = html(<EquipmentFilterCombobox options={opts} value="" onChange={() => undefined} placeholder="Skupina…" />);
    expect(out).not.toContain("data-active");
  });
});

describe("EquipmentTableActions", () => {
  it("stejné cíle a podmínky jako dřív, každá ikona má přístupný název", () => {
    const out = html(<EquipmentTableActions equipmentId={7} assignmentId={3} canEdit canAssign onPrintLabel={() => undefined} />);
    for (const [href, label] of [
      ["/equipment/7", "Detail"],
      ["/equipment/7/edit", "Upravit"],
      ["/equipment/protokol/predani?assignmentId=3", "Předávací protokol"],
      ["/equipment/protokol/vraceni?assignmentId=3", "Protokol o vrácení"],
    ]) {
      expect(attrOf(link(out, href)!, "aria-label")).toBe(label);
    }
    expect(out).toContain('aria-label="Přiřadit držiteli"');
    expect(out).toMatch(/<button[^>]*aria-label="Tisk štítku"/);
  });

  it("bez práv jen Detail a tisk přes kartu položky", () => {
    const out = html(<EquipmentTableActions equipmentId={7} canEdit={false} canAssign={false} />);
    expect(link(out, "/equipment/7/edit")).toBeUndefined();
    expect(out).not.toContain("Přiřadit držiteli");
    expect(out).not.toContain("protokol");
    expect(out).toContain('aria-label="Tisk štítku na kartě položky"');
  });
});

describe("EquipmentCodeBadge", () => {
  it("kopírovací tlačítka mají přístupný název, karta je z tokenů", () => {
    const out = html(<EquipmentCodeBadge primaryLabel="Inventární číslo" primaryCode="100001" secondaryCode="Q-1" />);
    expect(out.match(/aria-label="Kopírovat"/g)).toHaveLength(2);
    expect(out).toContain("bg-[var(--mj-surface-raised)]");
  });
});

describe("EquipmentListClient: tabulka (Review Focus 5)", () => {
  const longName = "Velmi dlouhý název položky majetku pro kontrolu zkrácení řádku v tabulce přehledu evidence".padEnd(90, "x");
  const row: EquipmentListRow = {
    id: 42,
    name: longName,
    brandModel: "Značka / Model",
    serialNumber: "SN-1",
    assetTag: "100042",
    location: null,
    categoryName: "Nářadí",
    responsibleName: "Testová Osoba",
    status: "přiřazeno",
    quantity: 1,
    assignedToName: "Držitel Testový",
    assignedToUserId: 5,
    assignmentId: 9,
    purchaseDate: "2026-11-18T00:00:00.000Z",
    purchasePrice: 12345678.9,
    ageText: "0 let",
    ageFromRecord: false,
  };
  const render = (view: "table" | "cards") =>
    html(<EquipmentListClient rows={[row]} sort="zapis" dir="desc" view={view} canEdit canAssign />);

  it("název přes 80 znaků je zkrácený s title, cena vpravo s tabular-nums", () => {
    expect(longName.length).toBeGreaterThan(80);
    const out = render("table");
    const cells = [...out.matchAll(/<td[^>]*>/g)].map((m) => m[0]);
    const nameCell = cells.find((c) => attrOf(c, "title") === longName);
    expect(nameCell).toBeDefined();
    expect(nameCell).toMatch(/\btruncate\b/);
    const priceCell = cells[9];
    expect(priceCell).toMatch(/\btext-right\b/);
    expect(priceCell).toMatch(/\btabular-nums\b/);
    expect(out).toContain(formatEquipmentPrice(12345678.9));
  });

  it("sloupce ve stejném pořadí jako dřív (kategorie 6. buňka, e2e na ni míří)", () => {
    const out = render("table");
    const heads = [...out.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    expect(heads.slice(1).map((h) => h.split(" ")[0])).toEqual([
      "Název",
      "Inv.",
      "Značka",
      "Sériové",
      "Kategorie",
      "Zodpovědná",
      "Status",
      "Nákup",
      "Cena",
      "Stáří",
      "Akce",
    ]);
    const cells = [...out.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    expect(cells[5]).toBe("Nářadí");
  });

  it("zachová výběr, hromadné akce, hledání, řazení, přepínač a filtry", () => {
    const out = render("table");
    for (const text of [
      "Vybrat vše",
      "Umístit do místnosti",
      "Přiřadit držiteli",
      "Tisk štítků",
      "Skenovat a spárovat",
      "Sestupně",
      "Seznam",
      "Karty",
      "Položek vybavení:",
    ]) {
      expect(out, text).toContain(text);
    }
    expect(out).toContain('placeholder="název, inv. číslo, S/N…"');
    expect(out).toContain('aria-label="Řadit podle"');
    expect(out).toContain('aria-label="Skupina…"');
    expect(out).toContain('aria-label="Osoba…"');
    expect(out).toContain(`aria-label="Vybrat ${longName}"`);
  });

  it("karty: název odkazem na detail se zkrácením a title", () => {
    const out = render("cards");
    const a = link(out, "/equipment/42");
    expect(attrOf(a!, "title")).toBe(longName);
    expect(a).toMatch(/\btruncate\b/);
    expect(out).toContain("Filtry:");
  });
});

describe("page.tsx: záložky a dlaždice", () => {
  const source = readFileSync(path.join(__dirname, "..", "page.tsx"), "utf8");

  it("záložky přehledu mají vlastní název, odlišný od navigace modulu", () => {
    expect(source).toMatch(/ariaLabel="Záložky přehledu"\s+linkCurrent="true"/);
  });

  it("dlaždice mimo navigaci počítají canSeeRequests stejně jako layout (canSeeEquipmentRequests)", () => {
    expect(source).toMatch(/canSeeRequests: userId > 0 \? await canSeeEquipmentRequests\(userId\) : false/);
  });
});

describe("EquipmentRequestsTab: povinné výběry schvalovatele", () => {
  it("oba Selecty schvalovatele mají aria-required (bez nativního required)", () => {
    const source = readFileSync(path.join(__dirname, "..", "EquipmentRequestsTab.tsx"), "utf8");
    for (const id of ["req-approval-", "req-reroute-"]) {
      const block = source.slice(source.indexOf(`<Select\n                          id={\`${id}`));
      const tag = block.slice(0, block.indexOf("/>"));
      expect(tag, id).toContain("aria-required");
      expect(tag, id).not.toMatch(/\srequired\b/);
    }
  });
});

describe("EquipmentRequestsTab: patičky karet v řádku zarovnané (R40)", () => {
  it("karta je flex sloupec a patička „Detail a akce“ má mt-auto", () => {
    const source = readFileSync(path.join(__dirname, "..", "EquipmentRequestsTab.tsx"), "utf8");
    const cardStart = source.indexOf("ref={(el) => { cardRefs.current[r.id] = el; }}");
    expect(cardStart).toBeGreaterThan(-1);
    const cardClass = source.slice(cardStart, source.indexOf("}`}", cardStart));
    expect(cardClass).toMatch(/className=\{`flex min-w-0 flex-col /);
    const toggle = source.indexOf('{expandedId === r.id ? "Skrýt" : "Detail a akce"}');
    const footerOpen = source.lastIndexOf("<div className=", toggle);
    expect(source.slice(footerOpen, source.indexOf(">", footerOpen))).toMatch(/className="mt-auto border-t /);
  });
});

describe("Tabs: dvě záložky se stejným href (Požadavky → zpět na Vybavení)", () => {
  it("klíče položek jsou různé i při stejném href", () => {
    const items = [
      { href: "/equipment", label: "Vybavení", active: false },
      { href: "/equipment", label: "Požadavky", active: true },
    ];
    const keys = items.map((item, i) => itemKey(item, i));
    expect(new Set(keys).size).toBe(2);
    const out = html(<Tabs ariaLabel="Majetek" linkCurrent="true" items={items} />);
    expect(out.match(/<a /g)).toHaveLength(2);
  });
});

describe("výchozí rozsah Přehledu (rozhodnutí Vojty 14. 12. 2026: správcům rovnou všechno vybavení)", () => {
  it("správce evidence bez parametru vidí celou evidenci, zaměstnanec své vybavení", () => {
    expect(resolveOverviewScope(undefined, true)).toBe("all");
    expect(resolveOverviewScope(undefined, false)).toBe("mine");
  });
  it("výslovný parametr má přednost (správce se přepne na své vybavení přes scope=mine)", () => {
    expect(resolveOverviewScope("mine", true)).toBe("mine");
    expect(resolveOverviewScope("all", true)).toBe("all");
    expect(resolveOverviewScope("all", false)).toBe("all");
    expect(resolveOverviewScope("nesmysl", true)).toBe("all");
    expect(resolveOverviewScope("nesmysl", false)).toBe("mine");
  });
  it("odkaz na Moje vybavení nese scope=mine, jinak by správce skončil zase v celé evidenci", () => {
    expect(equipmentListPath({ scope: "mine" })).toBe("/equipment?scope=mine");
    expect(equipmentListPath({ tab: "requests", scope: "mine" })).toBe("/equipment?tab=requests&scope=mine");
  });
});
