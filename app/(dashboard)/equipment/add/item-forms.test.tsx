import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Formulář přidání položky (`/equipment/add`), rozvržení formulářů, zodpovědná osoba a dialog tisku
 * štítků v novém vzhledu (Task 10 vlny 1).
 *
 * Klientské komponenty se renderují přes renderToStaticMarkup (bez efektů, tedy bez načtení dat).
 * Formulář úpravy má vlastní soubor `[id]/edit/edit-form.test.tsx`, protože podvrhuje `useState`
 * (podvržení modulu platí pro celý soubor). Kontrolují se jména a pořadí polí, propojení popisků,
 * jediná primární akce a zachované texty. Odeslání a chyby z API ověřuje controller na kopii DB
 * a Playwright (e2e/majetek-ui.spec.ts).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  useParams: () => ({ id: "5" }),
  usePathname: () => "/equipment/add",
  useSearchParams: () => new URLSearchParams(),
}));

import { EquipmentResponsibleEditor } from "../_components/EquipmentResponsibleEditor";
import { FOCUS_GAP_PX, FORM_FOCUS_CLEARANCE, focusOverlap } from "../_components/FormLayout";
import { LabelPrintDialog, SheetPicker } from "../_components/LabelPrintDialog";
import { AddEquipmentForm } from "./AddEquipmentForm";

const html = (el: ReactElement) => renderToStaticMarkup(el);
const MODULE_DIR = path.resolve(__dirname, "..");

/** Třída primárního tlačítka sady (podle ní se počítají červené akce). */
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";
const countOf = (haystack: string, needle: string) => haystack.split(needle).length - 1;
const screenOnly = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");

/** id všech `<input>`/`<textarea>`/spouštěčů výběru v pořadí dokumentu. */
function controlIds(markup: string): string[] {
  return [...markup.matchAll(/<(?:input|textarea|button)\b[^>]*\sid="(eq-[^"]+|edit-[^"]+)"/g)].map((m) => m[1]);
}

/** Celá značka `<input>` s daným id (atributy v libovolném pořadí). */
function inputTag(markup: string, id: string): string {
  return markup.match(new RegExp(`<input\\b[^>]*\\sid="${id}"[^>]*>`))?.[0] ?? "";
}

/** Text primárního tlačítka (bez značek). */
function primaryButtonText(markup: string): string {
  const match = markup.match(new RegExp(`<button[^>]*class="[^"]*${PRIMARY_MARK.replace(/[[\]()]/g, "\\$&")}[^"]*"[^>]*>([\\s\\S]*?)</button>`));
  return match ? match[1].replace(/<[^>]+>/g, "") : "";
}

describe("formulář přidání položky", () => {
  const m = html(<AddEquipmentForm initialRoomId="" />);

  it("pole v dnešním pořadí a s dnešními id (cíle fokusu při chybě)", () => {
    expect(controlIds(m)).toEqual([
      "eq-invoice",
      "eq-date",
      "eq-price",
      "eq-supplier",
      "eq-asset-tag",
      "eq-name",
      "eq-category",
      "eq-units",
      "eq-brand",
      "eq-model",
      "eq-serial-0",
      "eq-room",
      "eq-warranty",
      "eq-description",
      "eq-notes",
    ]);
  });

  it("popisky propojené s poli, povinná pole s aria-required, nápovědy zachované", () => {
    for (const id of ["eq-invoice", "eq-date", "eq-price", "eq-supplier", "eq-name", "eq-category", "eq-units", "eq-room", "eq-warranty", "eq-description", "eq-notes"]) {
      expect(m).toContain(`for="${id}"`);
    }
    expect(m).toMatch(/<input[^>]*id="eq-invoice"[^>]*aria-required="true"/);
    expect(m).toMatch(/<input[^>]*id="eq-name"[^>]*aria-required="true"/);
    expect(m).toMatch(/<input[^>]*id="eq-invoice"[^>]*aria-describedby="eq-invoice-hint"/);
    expect(m).toContain("Faktura, dodací list nebo jiný doklad o pořízení.");
    expect(m).toContain("Bez DPH. Pokud jste DPH neuplatnili");
    expect(m).toContain("Každý kus dostane vlastní inventární číslo a QR štítek (max ");
    // Bez nativního required: kontrolu dělá validateNewItemInput (formulář má noValidate + checkValidity).
    expect(m).not.toMatch(/<input[^>]*\srequired=""/);
    expect(m).toMatch(/<form[^>]*novalidate=""/i);
  });

  it("sekce, nadpis a texty jako dřív", () => {
    expect(m).toMatch(/<h1[^>]*>Zařadit majetek<\/h1>/);
    for (const title of ["Doklad o pořízení", "Položka", "Umístění a podrobnosti"]) {
      expect(m).toMatch(new RegExp(`<h2[^>]*>${title}</h2>`));
    }
    expect(m).toContain("Inventární číslo</legend>");
    expect(m).toContain("Přidělit automaticky z číselné řady drobného majetku");
    expect(m).toContain("Zadat ručně — číslo z ABRA Gen (odepisovaný majetek)");
    expect(m).toContain("Vyberte skupinu");
    expect(m).toContain("— Bez místnosti —");
  });

  it("jediná primární akce je Zařadit (submit), Zrušit a Zpět vedou na seznam", () => {
    expect(countOf(screenOnly(m), PRIMARY_MARK)).toBe(1);
    expect(primaryButtonText(m)).toBe("Zařadit");
    expect(m).toMatch(new RegExp(`<button[^>]*type="submit"[^>]*class="[^"]*${PRIMARY_MARK.replace(/[[\]()]/g, "\\$&")}`));
    expect(countOf(m, 'href="/equipment?scope=all"')).toBe(2);
    expect(m).toContain(">Zrušit</a>");
  });
});

describe("přilepená lišta akcí nezakryje pole s fokusem (WCAG 2.2, 2.4.11)", () => {
  const m = html(<AddEquipmentForm initialRoomId="" />);

  it("formulář přidání má odstup pro posun na fokus a lišta je označená", () => {
    expect(FORM_FOCUS_CLEARANCE).toBe("[&_:is(input,textarea,select,button,a)]:scroll-mb-24");
    expect(m).toMatch(/<form\b[^>]*class="[^"]*\[&amp;_:is\(input,textarea,select,button,a\)\]:scroll-mb-24/);
    expect(m).toMatch(/<div[^>]*data-form-actions=""[^>]*class="[^"]*sticky bottom-0/);
  });

  it("spouštěč výběru (role=combobox) je <button>, takže na něj odstup platí", () => {
    expect(m).toMatch(/<button[^>]*role="combobox"[^>]*id="eq-category"|<button[^>]*id="eq-category"[^>]*role="combobox"/);
  });

  it("focusOverlap: o kolik posunout, aby pole skončilo aspoň FOCUS_GAP_PX nad lištou", () => {
    const bar = { top: 538, bottom: 600 };
    // Pole celé nad lištou s dostatečnou mezerou: žádný posun.
    expect(focusOverlap({ top: 400, bottom: 436 }, bar)).toBe(0);
    expect(focusOverlap({ top: 486, bottom: 538 - FOCUS_GAP_PX }, bar)).toBe(0);
    // Pole těsně nad lištou (mezera menší než FOCUS_GAP_PX): dorovná mezeru.
    expect(focusOverlap({ top: 494, bottom: 530 }, bar)).toBe(530 + FOCUS_GAP_PX - 538);
    // Pole celé pod lištou (Tab bez posunu prohlížeče): posun o výšku překryvu + mezeru.
    expect(focusOverlap({ top: 550, bottom: 586 }, bar)).toBe(586 + FOCUS_GAP_PX - 538);
    // Pole až pod lištou v jejím místě v toku (lišta není přilepená): bez posunu.
    expect(focusOverlap({ top: 610, bottom: 646 }, bar)).toBe(0);
    // Necelé pixely se zaokrouhlí nahoru.
    expect(focusOverlap({ top: 500, bottom: 530.2 }, bar, 8)).toBe(1);
  });
});

describe("zodpovědná osoba (skupina) jako nadpis", () => {
  const props = { categoryId: 3, categoryName: "Sk", currentUserId: null, currentPerson: null } as const;

  it("na detailu (karta) je h2, ve formuláři h3 ve vzhledu popisku", () => {
    expect(html(<EquipmentResponsibleEditor {...props} canEdit={false} />)).toMatch(/<h2[^>]*>Zodpovědná osoba \(skupina\)<\/h2>/);
    const field = html(<EquipmentResponsibleEditor {...props} canEdit={false} layout="field" />);
    expect(field).toMatch(/<h3[^>]*style="font-family:var\(--mj-font-body\)"[^>]*>Zodpovědná osoba \(skupina\)<\/h3>/);
    expect(field).toContain("— Bez zodpovědné osoby");
  });

  it("s výběrem je text nadpisu zároveň popiskem výběru", () => {
    const ed = html(<EquipmentResponsibleEditor {...props} canEdit />);
    expect(ed).toMatch(/<h2[^>]*><label for="responsible-3">Zodpovědná osoba \(skupina\)<\/label><\/h2>/);
    expect(ed).toContain('id="responsible-3"');
  });
});

describe("dialog tisku štítků — obrazovka v sadě", () => {
  it("pole Začít na pozici je Input sady s popiskem", () => {
    const d = html(<LabelPrintDialog open={false} kind="item" ids={[1, 2]} canConfirm onClose={() => undefined} />);
    expect(d).toContain('for="label-start"');
    expect(inputTag(d, "label-start")).toContain('type="number"');
    expect(d).toContain("Tisk štítků — ");
    expect(d).toContain("Načítám nastavení štítků…");
    expect(d).toContain("Tiskněte ve skutečné velikosti (100 %)");
  });

  it("„z N“ zůstává součástí pole pro čtečku (aria-describedby, dřív text uvnitř popisku)", () => {
    const d = html(<LabelPrintDialog open={false} kind="item" ids={[1, 2]} canConfirm onClose={() => undefined} />);
    expect(inputTag(d, "label-start")).toContain('aria-describedby="label-start-of"');
    expect(d).toMatch(/<span id="label-start-of"[^>]*>z <!-- -->\d+<\/span>|<span id="label-start-of"[^>]*>z \d+<\/span>/);
    expect(countOf(d, 'id="label-start-of"')).toBe(1);
  });

  it("náhled archu: použité, tištěné a prázdné pozice z proměnných --mj-*, vybraný začátek bez červené", () => {
    const spec = { cols: 2, rows: 2, labelWidthMm: 70, labelHeightMm: 37 } as unknown as Parameters<typeof SheetPicker>[0]["spec"];
    const s = html(<SheetPicker spec={spec} start={2} count={2} onPick={() => undefined} />);
    expect(s).toContain('aria-label="Začít na pozici 1"');
    expect(s).toMatch(/aria-label="Začít na pozici 2" aria-pressed="true"/);
    expect(s).toContain("bg-[var(--mj-line)]");
    expect(s).toContain("bg-[var(--mj-info-soft)]");
    expect(s).toContain("ring-[color:var(--mj-ink)]");
    expect(s).not.toContain("primary");
  });
});

describe("Task 10 bez tokenů tématu IGIS", () => {
  const IGIS_TOKEN =
    /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|ring)-(?:card|muted|muted-foreground|border|primary|primary-foreground|destructive|foreground|background)(?:\/\d{1,3})?(?![\w-])|\((?:--success|--warning|--danger)\)/g;
  const files = [
    "add/AddEquipmentForm.tsx",
    "[id]/edit/EditEquipmentForm.tsx",
    "_components/FormLayout.tsx",
    "_components/LabelPrintDialog.tsx",
    "_components/EquipmentResponsibleEditor.tsx",
  ];
  it("formuláře, rozvržení a dialog tisku štítků používají jen --mj-*", () => {
    const offenders = files.flatMap((f) => {
      const found = readFileSync(path.join(MODULE_DIR, f), "utf8").match(IGIS_TOKEN) ?? [];
      return found.map((t) => `${f}: ${t}`);
    });
    expect(offenders).toEqual([]);
  });
});
