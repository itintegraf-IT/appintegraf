import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/equipment/inventura/7",
  useSearchParams: () => new URLSearchParams(),
}));

import type { FieldViewLine } from "@/lib/equipment/inventory-field-view";
import { fieldCounters, groupLinesByRoom } from "@/lib/equipment/inventory-field-view";
import { findForbiddenClasses } from "../../_theme/igis-classes";
import { MessageAlert } from "../../_components/ui/Alert";
import { DifferencesPanel } from "./DifferencesPanel";
import { DocumentPanel } from "./DocumentPanel";
import { CountDialog, ExplainDialog, ManualFindDialog, RoomSummaryDialog, SubmitDialog } from "./FieldDialogs";
import { InventoryFieldClient, type FieldInventoryInfo } from "./InventoryFieldClient";
import { RoomsPanel } from "./RoomsPanel";
import { StatusMessage } from "./FieldUi";

/**
 * Inventura skupiny (Task 14): terénní panely práce v místnostech (paleta B, vždy světlé, dotykové cíle ≥ 44 px,
 * vstupy 16 px, červená jen „Chybí“) a kancelářská část (rozdíly, doklad, revize, odevzdání) v běžném tématu.
 * Markup přes renderToStaticMarkup (bez DOM); interakce a průchod na kopii DB dělá controller.
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);
const classesOf = (tag: string | undefined) =>
  (tag ?? "").match(/\sclass="([^"]*)"/)?.[1].replace(/&amp;/g, "&").split(/\s+/) ?? [];
const tags = (markup: string, name: string): string[] => markup.match(new RegExp(`<${name}(\\s[^>]*)?>`, "g")) ?? [];
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
/** Výška v px z tříd (h-11 = 44, min-h-12 = 48); počítá i variantu „uvnitř terénu“ u dialogu, `max-sm:` ne. */
const heightPx = (classes: string[]) =>
  Math.max(
    0,
    ...classes.map((c) => {
      const m = c.match(/^(?:\[\[data-module-variant=teren\]_&\]:)?(?:min-)?h-(\d+)$/);
      return m ? Number(m[1]) * 4 : 0;
    }),
  );
/** Výška na telefonu: jako `heightPx`, ale `max-sm:h-11` přebije výchozí výšku. */
const phoneHeightPx = (classes: string[]) => {
  const phone = classes.map((c) => c.match(/^max-sm:(?:min-)?h-(\d+)$/)).find(Boolean);
  return phone ? Number(phone[1]) * 4 : heightPx(classes);
};

/** Celý prvek (outerHTML) začínající na indexu `start` (markup je dobře utvořený). */
function elementAt(markup: string, start: number): string {
  const name = markup.slice(start + 1).match(/^[a-z0-9]+/)![0];
  const re = new RegExp(`<${name}(?=[\\s>/])|</${name}>`, "g");
  re.lastIndex = start;
  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (m[0].startsWith("</")) {
      depth--;
      if (depth === 0) return markup.slice(start, m.index + m[0].length);
    } else {
      depth++;
    }
  }
  return markup.slice(start);
}

/** Rozsahy [začátek, konec) všech prvků s variantou terénu. */
function terrainRanges(markup: string): [number, number][] {
  const out: [number, number][] = [];
  const re = /data-module-variant="teren"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    const start = markup.lastIndexOf("<", m.index);
    out.push([start, start + elementAt(markup, start).length]);
  }
  return out;
}
const inTerrain = (markup: string, index: number) => terrainRanges(markup).some(([a, b]) => index >= a && index < b);
/** Prvky terénu (outerHTML) — vnořené se vrátí i samostatně. */
const terrainElements = (markup: string) => terrainRanges(markup).map(([a, b]) => markup.slice(a, b));
/** Otevírací tag tlačítka s daným textem (první výskyt). */
function buttonWithText(markup: string, text: string): string | undefined {
  const re = /<button(\s[^>]*)?>([\s\S]*?)<\/button>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (textOf(m[2]).trim() === text) return `<button${m[1] ?? ""}>`;
  }
  return undefined;
}
const indexOfButton = (markup: string, text: string) => {
  const tag = buttonWithText(markup, text);
  return tag ? markup.indexOf(tag) : -1;
};
/** Štítek (span s třídami) obsahující daný text. */
function badgeWithText(markup: string, text: string): string | undefined {
  const re = /<span(\s[^>]*)>(?:<svg[\s\S]*?<\/svg>|<span[^>]*><\/span>)<span[^>]*>([^<]*)<\/span><\/span>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (m[2] === text) return `<span${m[1]}>`;
  }
  return undefined;
}

const PRIMARY_BG = "bg-[var(--mj-action,var(--mj-primary))]";

function line(over: Partial<FieldViewLine> & Pick<FieldViewLine, "id" | "name" | "status">): FieldViewLine {
  return {
    itemId: over.id + 100,
    assetTag: `1007${over.id}`,
    photoUrl: null,
    foundMethod: null,
    expectedRoomId: null,
    expectedRoomName: null,
    foundRoomId: null,
    foundRoomName: null,
    itemRoomId: null,
    expectedQty: null,
    countedQty: null,
    isCounted: false,
    explanation: null,
    proposedAction: null,
    note: null,
    ...over,
  };
}

const ROOMS = [
  { id: 1, name: "Kancelář A", code: "101" },
  { id: 2, name: "Sklad B", code: "102" },
];

const LINES: FieldViewLine[] = [
  line({ id: 1, name: "Tiskárna laserová", status: "missing", expectedRoomId: 1, expectedRoomName: "Kancelář A", itemRoomId: 1 }),
  line({
    id: 2,
    name: "Monitor 27",
    status: "found",
    foundMethod: "scan",
    expectedRoomId: 1,
    expectedRoomName: "Kancelář A",
    foundRoomId: 1,
    foundRoomName: "Kancelář A",
    itemRoomId: 1,
  }),
  line({
    id: 3,
    name: "Klávesnice",
    status: "unexpected",
    foundMethod: "scan",
    expectedRoomId: 2,
    expectedRoomName: "Sklad B",
    foundRoomId: 1,
    foundRoomName: "Kancelář A",
    itemRoomId: 2,
  }),
  line({
    id: 4,
    name: "Židle konferenční",
    status: "missing",
    expectedRoomId: 2,
    expectedRoomName: "Sklad B",
    itemRoomId: 2,
    isCounted: true,
    expectedQty: 5,
  }),
];

const INVENTORY: FieldInventoryInfo = {
  id: 7,
  categoryName: "Výpočetní technika",
  campaignName: "Inventarizace 2026",
  status: "in_progress",
  method: "scan",
  returnedNote: null,
  submittedAt: null,
  approvedAt: null,
};

const field = (over: Partial<FieldInventoryInfo> = {}, openRoom: (typeof ROOMS)[number] | null = ROOMS[0], lines = LINES) =>
  html(<InventoryFieldClient inventory={{ ...INVENTORY, ...over }} lines={lines} openRoom={openRoom} rooms={ROOMS} />);

describe("InventoryFieldClient — práce v místnostech (terén, paleta B)", () => {
  const out = field();
  const terrain = terrainElements(out);
  const top = terrain[0];

  it("hlavička, stav, záložky a místnosti jsou v jednom terénním panelu s červeným proužkem značky", () => {
    expect(top).toBeDefined();
    expect(top).toContain("data-terrain-stripe");
    expect(top).toMatch(/<h1[^>]*>Inventura: Výpočetní technika<\/h1>/);
    expect(top).toContain('role="tablist"');
    expect(top).toContain('id="inv-manual"');
    expect(textOf(top)).toContain("Má tu být (2)");
    expect(textOf(top)).toContain("Místnosti skupiny");
    // odkaz zpět na seznam inventur s viditelným textem, dotykový cíl 44 px
    const back = tags(top, "a").find((a) => a.includes('href="/equipment/inventura"'));
    expect(back).toBeDefined();
    expect(heightPx(classesOf(back))).toBeGreaterThanOrEqual(44);
    expect(textOf(top)).toContain("Inventury");
  });

  it("hlavička jde přes TerrainHeader (R44): jeden proužek, řádek ≥ 56 px, zpět „Inventury“ s textem, h1 v těle za hlavičkou", () => {
    const header = elementAt(top, top.indexOf("<header"));
    expect((top.match(/data-terrain-stripe/g) ?? []).length).toBe(1);
    expect(header).toContain("data-terrain-stripe");
    expect(classesOf(tags(header, "header")[0])).toContain("border-[color:var(--mj-ink)]");
    expect(heightPx(classesOf(tags(header, "div")[1]))).toBeGreaterThanOrEqual(56);
    const back = tags(header, "a");
    expect(back).toHaveLength(1);
    expect(back[0]).toContain('href="/equipment/inventura"');
    expect(back[0]).not.toContain("aria-label");
    expect(textOf(header).trim()).toBe("Inventury");
    // nadpis zůstává v těle nad počítadly: v hlavičce není, v panelu je až za ní
    expect(header).not.toContain("<h1");
    expect(top.indexOf("<h1")).toBeGreaterThan(top.indexOf("</header>"));
    const src = readFileSync(path.join(__dirname, "InventoryFieldClient.tsx"), "utf8");
    expect(src).toContain("<TerrainHeader");
    expect(src).not.toContain("data-terrain-stripe");
  });

  it("počítadla v hlavičce zůstávají (nalezeno / zbývá / místností)", () => {
    expect(textOf(top)).toMatch(/Nalezeno 2 \/ 4 · zbývá 2 · místností 0\/2/);
    expect(textOf(top)).toContain("Inventarizace 2026");
  });

  it("otevřená místnost ukazuje název, kód a zbývající počet", () => {
    expect(textOf(top)).toContain("Otevřená místnost");
    expect(textOf(top)).toContain("Kancelář A (101)");
    expect(textOf(top)).toContain("Zbývá 1 z 2");
  });

  it("ruční zadání: vstup 48 px s písmem 16 px (iOS nepřibližuje), modré OK 48 px, nápověda", () => {
    const input = tags(top, "input").find((t) => t.includes('id="inv-manual"'));
    expect(classesOf(input)).toEqual(expect.arrayContaining(["text-[16px]", "h-12"]));
    expect(input).toMatch(/autocomplete="off"/i);
    expect(top).toMatch(/<label[^>]*for="inv-manual"[^>]*>Ruční zadání kódu<\/label>/);
    const ok = buttonWithText(top, "OK");
    expect(ok).toContain('type="submit"');
    expect(classesOf(ok)).toContain(PRIMARY_BG);
    expect(heightPx(classesOf(ok))).toBeGreaterThanOrEqual(44);
  });

  it("Najít ručně a Nalezeno ručně jsou obrysová tlačítka terénu ≥ 44 px", () => {
    for (const label of ["Najít ručně (položka bez štítku)", "Nalezeno ručně"]) {
      const b = buttonWithText(top, label);
      expect(b, label).toBeDefined();
      expect(classesOf(b)).toContain("text-[var(--mj-field-action)]");
      expect(heightPx(classesOf(b)), label).toBeGreaterThanOrEqual(44);
    }
  });

  it("stavy položek jsou plné štítky: Chybí v primární červené, Nalezeno zeleně, Nalezeno jinde v barvě varování", () => {
    expect(classesOf(badgeWithText(top, "Chybí"))).toEqual(expect.arrayContaining(["bg-[var(--mj-primary)]", "h-6"]));
    expect(classesOf(badgeWithText(top, "Nalezeno"))).toContain("bg-[var(--mj-success)]");
    expect(classesOf(badgeWithText(top, "Nalezeno jinde"))).toContain("bg-[var(--mj-warning)]");
  });

  it("červená v terénu jen pro Chybí a proužek značky: žádná --mj-danger ani červený text", () => {
    const chybi = (top.match(/>Chybí</g) ?? []).length;
    expect(chybi).toBeGreaterThan(0);
    expect((top.match(/bg-\[var\(--mj-primary\)\]/g) ?? []).length).toBe(chybi + 1);
    expect(top).not.toContain("--mj-danger");
    expect(top).not.toContain("--mj-primary-text");
  });

  it("záložky Místnosti / Rozdíly: role tab, aria-selected, 48 px, ikona chybějícího vysvětlení s přístupným názvem", () => {
    const tabs = tags(top, "button").filter((t) => t.includes('role="tab"'));
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toContain('aria-selected="true"');
    expect(tabs[1]).toContain('aria-selected="false"');
    for (const t of tabs) expect(heightPx(classesOf(t))).toBeGreaterThanOrEqual(44);
    expect(textOf(top)).toContain("Rozdíly (3)");
    expect(top).toContain('aria-label="chybí vysvětlení"');
    expect(top).toContain('aria-label="Části inventury"');
  });

  it("spodní lišta v terénu: Hotovo v místnosti (obrys) a Skenovat (modrá, aria-pressed), obě ≥ 44 px", () => {
    const bar = terrain.find((t) => t.includes("Hotovo v místnosti") && t.includes("Skenovat") && !t.includes("data-terrain-stripe"));
    expect(bar).toBeDefined();
    const done = buttonWithText(bar!, "Hotovo v místnosti");
    const scan = buttonWithText(bar!, "Skenovat");
    expect(classesOf(done)).toContain("text-[var(--mj-field-action)]");
    expect(classesOf(scan)).toContain(PRIMARY_BG);
    expect(scan).toContain('aria-pressed="false"');
    expect(heightPx(classesOf(done))).toBeGreaterThanOrEqual(44);
    expect(heightPx(classesOf(scan))).toBeGreaterThanOrEqual(44);
  });

  it("každé tlačítko a odkaz v terénních panelech (mimo dialogy) má dotykový cíl ≥ 44 px", () => {
    const panels = terrain.filter((t) => !t.includes("<dialog"));
    expect(panels.length).toBeGreaterThan(0);
    for (const p of panels) {
      for (const t of [...tags(p, "button"), ...tags(p, "a")]) {
        expect(heightPx(classesOf(t)), t).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it("terénní dialogy (počet, najít ručně, souhrn místnosti) jsou pod variantou terénu, revize a odevzdání ne", () => {
    const dialogs = [...out.matchAll(/<dialog[\s\S]*?<\/dialog>/g)].map((m) => ({ index: m.index!, body: m[0] }));
    const titled = (title: string) => dialogs.find((d) => d.body.includes(`>${title}</h2>`));
    for (const title of ["Zjištěný počet", "Najít ručně", "Hotovo: "]) {
      const d = titled(title);
      expect(d, title).toBeDefined();
      expect(inTerrain(out, d!.index), title).toBe(true);
    }
    for (const title of ["Vysvětlení rozdílu", "Odevzdat inventuru ke schválení?"]) {
      const d = titled(title);
      expect(d, title).toBeDefined();
      expect(inTerrain(out, d!.index), title).toBe(false);
    }
  });

  it("v markupu není žádná zakázaná třída (barvy IGIS, dark:, focus:ring, hex)", () => {
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});

describe("InventoryFieldClient — stavy inventury", () => {
  it("bez otevřené místnosti: výzva ke skenu QR místnosti a v liště Odevzdat… + Skenovat", () => {
    const out = field({}, null);
    expect(textOf(out)).toContain(
      "Naskenujte QR kód místnosti — uvidíte, co tu z vaší skupiny má být. Opětovný sken místnosti ji uzavře.",
    );
    expect(textOf(out)).not.toContain("Má tu být");
    const submit = indexOfButton(out, "Odevzdat…");
    expect(submit).toBeGreaterThan(-1);
    expect(inTerrain(out, submit)).toBe(true);
    expect(buttonWithText(out, "Hotovo v místnosti")).toBeUndefined();
    expect(buttonWithText(out, "Skenovat")).toBeDefined();
  });

  it("vráceno k doplnění: poznámka správce jako upozornění", () => {
    const out = field({ returnedNote: "Doplňte vysvětlení u tiskárny." });
    expect(textOf(out)).toContain("Vráceno k doplnění: Doplňte vysvětlení u tiskárny.");
  });

  it("odevzdaná: jen pro čtení — hláška, bez skenu, bez lišty a bez akcí řádků; místnosti zůstávají", () => {
    const out = field({ status: "submitted", submittedAt: "2026-12-08T10:00:00.000Z" }, null);
    expect(textOf(out)).toContain("Inventura je odevzdaná (8. 12. 2026) a čeká na schválení. Skenovat ani nic měnit už nejde.");
    expect(out).not.toContain('id="inv-manual"');
    // mimo (zavřené) dialogy — dialog Najít ručně má v DOM vlastní seznam jako dřív
    const page = out.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
    for (const label of ["Skenovat", "Odevzdat…", "Hotovo v místnosti", "Nalezeno ručně", "Najít ručně (položka bez štítku)"]) {
      expect(buttonWithText(page, label), label).toBeUndefined();
    }
    expect(textOf(out)).toContain("Místnosti skupiny");
  });

  it("schválená: uzamčená, s datem schválení", () => {
    const out = field({ status: "approved", approvedAt: "2026-12-10T10:00:00.000Z" }, null);
    expect(textOf(out)).toContain("Inventura je schválená (10. 12. 2026) a uzamčená.");
    expect(buttonWithText(out, "Skenovat")).toBeUndefined();
  });

  it("vrácená do stavu Probíhá s poznámkou se v režimu jen pro čtení poznámkou neukazuje", () => {
    const out = field({ status: "submitted", returnedNote: "Starší poznámka" }, null);
    expect(textOf(out)).not.toContain("Vráceno k doplnění");
  });

  it("inventura dokladem: kancelářská část (doklad, lišta Odevzdat…) bez varianty terénu, záložka Položky", () => {
    const docLines = [
      line({ id: 11, name: "Auto služební", status: "missing" }),
      line({ id: 12, name: "Licence CAD", status: "found", foundMethod: "document", note: "Faktura 2026/123" }),
    ];
    const out = field({ method: "document" }, null, docLines);
    expect(textOf(out)).toContain("Položky");
    const verify = indexOfButton(out, "Ověřit dokladem (0)");
    expect(verify).toBeGreaterThan(-1);
    expect(inTerrain(out, verify)).toBe(false);
    expect(classesOf(buttonWithText(out, "Ověřit dokladem (0)"))).toContain(PRIMARY_BG);
    const submit = indexOfButton(out, "Odevzdat…");
    expect(submit).toBeGreaterThan(-1);
    expect(inTerrain(out, submit)).toBe(false);
    // jedna červená hlavní akce: Odevzdat… v liště dokladové inventury není primary
    expect(classesOf(buttonWithText(out, "Odevzdat…"))).not.toContain(PRIMARY_BG);
    expect(buttonWithText(out, "Skenovat")).toBeUndefined();
    expect(out).not.toContain("data-terrain-stripe");
    expect(findForbiddenClasses(out)).toEqual([]);
    // hlavička stejná jako u skenu, jen v běžném tématu (linka --mj-line, bez proužku)
    const header = elementAt(out, out.indexOf("<header"));
    expect(classesOf(tags(header, "header")[0])).toContain("border-[color:var(--mj-line)]");
    expect(heightPx(classesOf(tags(header, "div")[0]))).toBeGreaterThanOrEqual(56);
    expect(tags(header, "a")[0]).toContain('href="/equipment/inventura"');
    expect(textOf(header).trim()).toBe("Inventury");
  });
});

describe("RoomsPanel — místnosti skupiny (terén)", () => {
  const groups = groupLinesByRoom(LINES);

  it("nese variantu terénu a ukazuje zbývající počet, otevřenou místnost a hotové místnosti", () => {
    const out = html(<RoomsPanel groups={groups} openRoomId={1} />);
    expect(terrainRanges(out)).toHaveLength(1);
    expect(terrainRanges(out)[0][0]).toBe(0);
    expect(textOf(out)).toContain("Kancelář A");
    expect(textOf(out)).toContain("Zbývá 1 z 2 · otevřená");
    expect(textOf(out)).toContain("Sklad B");
    expect(textOf(out).match(/Zbývá 1 z 2/g)).toHaveLength(2);
    const done = html(<RoomsPanel groups={groupLinesByRoom([LINES[1]])} openRoomId={null} />);
    expect(textOf(done)).toContain("Hotovo");
  });

  it("řádek místnosti (summary) je dotykový cíl ≥ 44 px, položky uvnitř mají plné štítky", () => {
    const out = html(<RoomsPanel groups={groups} openRoomId={null} />);
    const summaries = tags(out, "summary");
    expect(summaries.length).toBe(groups.length);
    for (const s of summaries) expect(heightPx(classesOf(s))).toBeGreaterThanOrEqual(44);
    expect(classesOf(badgeWithText(out, "Chybí"))).toContain("bg-[var(--mj-primary)]");
    expect(textOf(out)).toContain("Evidováno: Sklad B · Zjištěno: Kancelář A");
  });

  it("prázdný stav i tak v terénu", () => {
    const out = html(<RoomsPanel groups={[]} openRoomId={null} />);
    expect(out).toContain('data-module-variant="teren"');
    expect(textOf(out)).toContain("V této inventuře nejsou žádné položky.");
  });
});

describe("DifferencesPanel — rozdíly (kancelářská část, běžné téma)", () => {
  const withExtra = [
    ...LINES,
    line({
      id: 5,
      name: "Router",
      status: "found",
      foundMethod: "scan",
      isCounted: true,
      expectedQty: 3,
      foundRoomId: 1,
      foundRoomName: "Kancelář A",
      itemRoomId: null,
      explanation: "Přineseno z pobočky",
    }),
  ];
  const out = html(
    <DifferencesPanel
      lines={withExtra}
      rooms={ROOMS}
      readOnly={false}
      busyLineId={null}
      onExplain={() => undefined}
      onAssignRoom={() => undefined}
      onCount={() => undefined}
    />,
  );

  it("nenese variantu terénu a stavy jsou jemné štítky kancelářského vzhledu", () => {
    expect(out).not.toContain('data-module-variant="');
    expect(classesOf(badgeWithText(out, "Chybí"))).toContain("bg-[var(--mj-danger-soft)]");
  });

  it("zachovává nadpisy, texty a akce řádků", () => {
    const text = textOf(out);
    expect(text).toContain("Rozdíly (4)");
    expect(text).toContain("Chybí vysvětlení");
    expect(text).toContain("Zbývá spočítat — zadejte zjištěný počet");
    expect(text).toContain("Evidováno: Kancelář A");
    expect(text).toContain("Evidováno: Sklad B · Zjištěno: Kancelář A");
    expect(text).toContain("Vysvětlení: Přineseno z pobočky");
    expect(text).toContain("Bez místnosti v evidenci (1)");
    expect(text).toContain("Zjištěno: Kancelář A");
    for (const label of ["Vysvětlit", "Upravit vysvětlení", "Zadat počet", "Přesunout", "Zapsat místnost"]) {
      expect(buttonWithText(out, label), label).toBeDefined();
    }
  });

  it("tlačítka mají sadu (secondary) a na telefonu 44 px", () => {
    for (const label of ["Vysvětlit", "Zadat počet", "Přesunout", "Zapsat místnost"]) {
      const b = buttonWithText(out, label);
      expect(classesOf(b), label).toContain("border-[color:var(--mj-line-strong)]");
      expect(phoneHeightPx(classesOf(b)), label).toBeGreaterThanOrEqual(44);
    }
  });

  it("jen pro čtení: bez akcí; bez rozdílů: potvrzující text", () => {
    const ro = html(
      <DifferencesPanel
        lines={LINES}
        rooms={ROOMS}
        readOnly
        busyLineId={null}
        onExplain={() => undefined}
        onAssignRoom={() => undefined}
        onCount={() => undefined}
      />,
    );
    expect(tags(ro, "button")).toEqual([]);
    const none = html(
      <DifferencesPanel
        lines={[LINES[1]]}
        rooms={ROOMS}
        readOnly={false}
        busyLineId={null}
        onExplain={() => undefined}
        onAssignRoom={() => undefined}
        onCount={() => undefined}
      />,
    );
    expect(textOf(none)).toContain("Žádné rozdíly — vše nalezeno na svém místě.");
  });

  it("v markupu není žádná zakázaná třída", () => {
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});

describe("DocumentPanel — inventura dokladem (kancelářská část)", () => {
  const docLines = [
    line({ id: 11, name: "Auto služební", status: "missing" }),
    line({ id: 12, name: "Licence CAD", status: "found", foundMethod: "document", note: "Faktura 2026/123" }),
  ];

  it("pole Doklad, výběr, ověření a zaškrtávání neověřených; bez varianty terénu", () => {
    const out = html(<DocumentPanel lines={docLines} readOnly={false} onVerify={async () => null} />);
    expect(out).not.toContain('data-module-variant="');
    expect(out).toMatch(/<label[^>]*for="inv-doc-note"[^>]*>Doklad<\/label>/);
    expect(tags(out, "input").some((t) => t.includes('id="inv-doc-note"') && /maxlength="255"/i.test(t))).toBe(true);
    expect(buttonWithText(out, "Vybrat vše neověřené")).toBeDefined();
    expect(buttonWithText(out, "Ověřit dokladem (0)")).toBeDefined();
    expect(textOf(out)).toContain("Ověřit tímto dokladem");
    expect(textOf(out)).toContain("Doklad: Faktura 2026/123");
    expect(tags(out, "input").filter((t) => t.includes('type="checkbox"'))).toHaveLength(1);
    expect(findForbiddenClasses(out)).toEqual([]);
  });

  it("jen pro čtení: bez formuláře a zaškrtávátek", () => {
    const out = html(<DocumentPanel lines={docLines} readOnly onVerify={async () => null} />);
    expect(out).not.toContain('id="inv-doc-note"');
    expect(tags(out, "input")).toEqual([]);
  });
});

describe("FieldDialogs", () => {
  it("CountDialog: pole počtu 48 px s písmem ≥ 16 px a chyba propojená přes aria-describedby", () => {
    const out = html(
      <CountDialog line={LINES[3]} busy={false} error="Zadejte celé číslo." onSave={() => undefined} onCancel={() => undefined} />,
    );
    const input = tags(out, "input").find((t) => t.includes('id="inv-count"'));
    expect(input).toContain('type="number"');
    expect(input).toContain('aria-describedby="inv-count-error"');
    expect(input).toContain('aria-invalid="true"');
    const size = classesOf(input).map((c) => c.match(/^text-\[(\d+)px\]$/)).find(Boolean);
    expect(Number(size?.[1])).toBeGreaterThanOrEqual(16);
    expect(heightPx(classesOf(input))).toBeGreaterThanOrEqual(44);
    expect(out).toMatch(/id="inv-count-error"[^>]*role="alert"|role="alert"[^>]*id="inv-count-error"/);
    expect(textOf(out)).toMatch(/V evidenci: 5 ks ?\. Kolik kusů je tu skutečně\? Počet 0 znamená, že položka chybí\./);
  });

  it("ManualFindDialog: hledání 16 px, chybějící položky s tlačítky ≥ 44 px", () => {
    const out = html(
      <ManualFindDialog open lines={LINES} openRoomName="Kancelář A" busyLineId={null} error="" onFound={() => undefined} onCancel={() => undefined} />,
    );
    const input = tags(out, "input").find((t) => t.includes('id="inv-find"'));
    expect(classesOf(input)).toContain("text-[16px]");
    expect(textOf(out)).toContain("Nález se zapíše do otevřené místnosti Kancelář A.");
    expect(buttonWithText(out, "Nalezeno ručně")).toBeDefined();
    expect(buttonWithText(out, "Zadat počet")).toBeDefined();
    for (const label of ["Nalezeno ručně", "Zadat počet"]) {
      expect(heightPx(classesOf(buttonWithText(out, label))), label).toBeGreaterThanOrEqual(44);
    }
  });

  it("RoomSummaryDialog: souhrn s chybějícími položkami", () => {
    const out = html(
      <RoomSummaryDialog
        summary={{ roomName: "Kancelář A", found: 3, missing: [{ id: 1, name: "Tiskárna laserová", assetTag: "100733", photoUrl: null }] }}
        onClose={() => undefined}
      />,
    );
    expect(textOf(out)).toContain("Nalezeno: 3 · Chybí: 1");
    expect(textOf(out)).toContain("Tiskárna laserová");
    expect(textOf(out)).toContain("Chybí");
  });

  it("ExplainDialog: textarea, návrh řešení jako přepínače a chyba", () => {
    const out = html(
      <ExplainDialog line={LINES[2]} busy={false} error="Vysvětlení je povinné." onSave={() => undefined} onCancel={() => undefined} />,
    );
    expect(tags(out, "textarea").some((t) => t.includes('id="inv-explain"') && /maxlength="500"/i.test(t))).toBe(true);
    const radios = tags(out, "input").filter((t) => t.includes('name="inv-proposed"'));
    expect(radios).toHaveLength(3);
    expect(textOf(out)).toContain("Přesunout do zjištěné místnosti");
    expect(textOf(out)).toContain("Vysvětlení je povinné.");
    expect(out).toContain('role="alert"');
  });

  it("ExplainDialog: Vysvětlení má 16 px i výšku řádku 22 px (tailwind-merge ji s text-[16px] nezahodí)", () => {
    const out = html(<ExplainDialog line={LINES[2]} busy={false} error="" onSave={() => undefined} onCancel={() => undefined} />);
    const cls = classesOf(tags(out, "textarea").find((t) => t.includes('id="inv-explain"')));
    expect(cls).toEqual(expect.arrayContaining(["text-[16px]", "leading-[22px]"]));
    expect(cls).not.toContain("text-[15px]");
  });

  it("textová pole všech dialogů inventury mají písmo ≥ 16 px (iOS při fokusu nepřibližuje; R44 — Vysvětlení bylo 15 px)", () => {
    const dialogs = [
      html(<ExplainDialog line={LINES[2]} busy={false} error="" onSave={() => undefined} onCancel={() => undefined} />),
      html(<CountDialog line={LINES[3]} busy={false} error="" onSave={() => undefined} onCancel={() => undefined} />),
      html(
        <ManualFindDialog open lines={LINES} openRoomName="Kancelář A" busyLineId={null} error="" onFound={() => undefined} onCancel={() => undefined} />,
      ),
    ];
    const fields = dialogs.flatMap((out) =>
      [...tags(out, "input"), ...tags(out, "textarea")].filter((t) => !/type="(hidden|checkbox|radio)"/.test(t)),
    );
    expect(fields.some((t) => t.includes('id="inv-explain"'))).toBe(true);
    for (const f of fields) {
      const sizes = classesOf(f).map((c) => c.match(/^text-\[(\d+)px\]$/)).filter(Boolean);
      expect(sizes, f).toHaveLength(1);
      expect(Number(sizes[0]![1]), f).toBeGreaterThanOrEqual(16);
    }
  });

  it("SubmitDialog: souhrn a překážky odevzdání jako alert", () => {
    const out = html(
      <SubmitDialog
        open
        counters={fieldCounters(LINES)}
        lines={LINES}
        busy={false}
        error=""
        blockers={["U 2 chybějících položek chybí vysvětlení."]}
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    const text = textOf(out);
    expect(text).toContain("Nalezeno 2 z 4");
    expect(text).toContain("Chybí: 2 (bez vysvětlení 2)");
    expect(text).toContain("Nalezeno jinde: 1");
    expect(text).toContain("Inventuru zatím nelze odevzdat:");
    expect(text).toContain("U 2 chybějících položek chybí vysvětlení.");
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});

describe("StatusMessage (kancelářská část) = MessageAlert sady (jedna implementace s Nastavením)", () => {
  const TONES = ["success", "warning", "info", "error"] as const;

  it("pro všechny tóny, s doplňkem i bez, vykreslí totéž co MessageAlert", () => {
    for (const tone of TONES) {
      const message = { tone, text: `Text ${tone}` };
      expect(renderToStaticMarkup(<StatusMessage message={message} />)).toBe(
        renderToStaticMarkup(<MessageAlert message={message} />),
      );
      expect(
        renderToStaticMarkup(
          <StatusMessage message={message}>
            <button type="button">Akce</button>
          </StatusMessage>,
        ),
      ).toBe(
        renderToStaticMarkup(
          <MessageAlert message={message}>
            <button type="button">Akce</button>
          </MessageAlert>,
        ),
      );
    }
  });

  it("značky hlášky se nezměnily (stejné jako dřívější SettingsNotice / StatusMessage)", () => {
    const out = renderToStaticMarkup(
      <MessageAlert message={{ tone: "error", text: "Text error" }}>
        <p className="m-0">Doplněk</p>
      </MessageAlert>,
    ).replace(/<svg[^>]*>.*<\/svg>/, "<svg/>");
    expect(out).toBe(
      '<div role="alert" class="flex gap-3 rounded-[var(--mj-radius-md)] border border-current px-4 py-3 text-[14px] leading-5 bg-[var(--mj-danger-soft)] text-[var(--mj-danger)]"><svg/><div class="min-w-0 text-[var(--mj-ink)]"><strong class="block font-bold text-[var(--mj-ink)]">Chyba</strong><p class="m-0">Text error</p><div class="mt-2 flex flex-col items-start gap-2"><p class="m-0">Doplněk</p></div></div></div>',
    );
    const status = renderToStaticMarkup(<MessageAlert message={{ tone: "success", text: "Hotovo" }} />);
    expect(status).toContain('role="status"');
    expect(status).not.toContain("<strong");
    expect(status).not.toContain("mt-2 flex flex-col");
  });
});
