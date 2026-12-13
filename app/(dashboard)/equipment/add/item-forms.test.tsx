import { readFileSync } from "fs";
import path from "path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Formuláře položky (`/equipment/add`, `/equipment/[id]/edit`) a dialog tisku štítků v novém vzhledu
 * (Task 10 vlny 1).
 *
 * Klientské komponenty se renderují přes renderToStaticMarkup (bez efektů, tedy bez načtení dat).
 * Formulář úpravy ukazuje do načtení jen „Načítání…“: test proto podvrhne `useState`, aby počáteční
 * `loadingData = true` začínal jako `false` (jediný stav s výchozí hodnotou `true`), a vykreslí prázdný
 * formulář. Kontrolují se jména a pořadí polí, propojení popisků, jediná primární akce a zachované texty.
 * Odeslání a chyby z API ověřuje controller na kopii DB a Playwright (e2e/majetek-ui.spec.ts).
 */

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: ((initial: unknown) => actual.useState(initial === true ? false : initial)) as typeof actual.useState,
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  useParams: () => ({ id: "5" }),
  usePathname: () => "/equipment/add",
  useSearchParams: () => new URLSearchParams(),
}));

import { EquipmentResponsibleEditor } from "../_components/EquipmentResponsibleEditor";
import { LabelPrintDialog, SheetPicker } from "../_components/LabelPrintDialog";
import { EditEquipmentForm } from "../[id]/edit/EditEquipmentForm";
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

describe("formulář úpravy položky", () => {
  const manage = html(<EditEquipmentForm canManageRegister />);
  const plain = html(<EditEquipmentForm canManageRegister={false} />);

  it("pole v dnešním pořadí; účetní údaje jen pro správu evidence", () => {
    const base = [
      "edit-name",
      "edit-category",
      "edit-status",
      "edit-brand",
      "edit-model",
      "edit-serial-number",
      "edit-purchase-date",
      "edit-purchase-price",
      "edit-supplier",
      "edit-invoice-number",
    ];
    const rest = ["edit-location", "edit-room", "edit-warranty", "edit-disposed-at", "edit-disposal-reason", "edit-description", "edit-notes"];
    expect(controlIds(manage)).toEqual([...base, "edit-in-service-date", "edit-cost-center", "edit-gl-account", ...rest]);
    expect(controlIds(plain)).toEqual([...base, ...rest]);
    expect(manage).toContain("Účetní údaje (správa evidence)</legend>");
    expect(plain).not.toContain("Účetní údaje");
  });

  it("nativní validace zůstává: Název required, Kategorie povinný výběr, cena type=number", () => {
    expect(inputTag(manage, "edit-name")).toContain('required=""');
    expect(inputTag(manage, "edit-purchase-price")).toContain('type="number"');
    expect(manage).not.toMatch(/<form[^>]*novalidate/i);
    expect(manage).toContain("Vyberte kategorii");
    expect(manage).toContain("— Nezadáno —");
  });

  it("jediná primární akce je Uložit, Zrušit a Zpět vedou na detail", () => {
    expect(countOf(screenOnly(manage), PRIMARY_MARK)).toBe(1);
    expect(primaryButtonText(manage)).toBe("Uložit");
    expect(countOf(manage, 'href="/equipment/5"')).toBe(2);
    expect(manage).toMatch(/<h1[^>]*>Upravit vybavení<\/h1>/);
    expect(manage).toContain("Vybavení");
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
