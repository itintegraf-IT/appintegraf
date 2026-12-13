import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Formulář úpravy položky (`/equipment/[id]/edit`) v novém vzhledu (Task 10 vlny 1).
 *
 * Komponenta se renderuje přes renderToStaticMarkup (bez efektů, tedy bez načtení dat) a do načtení
 * ukazuje jen „Načítání…“. Test proto podvrhne `useState`, aby počáteční `loadingData = true` začínal
 * jako `false` (jediný stav s výchozí hodnotou `true` v komponentě i v prvcích, které vykresluje),
 * a vykreslí prázdný formulář. Podvržení platí pro celý soubor, a proto je test úpravy ve vlastním
 * souboru: ostatní testy formulářů (`add/item-forms.test.tsx`) běží se skutečným `useState`.
 * Kontrolují se jména a pořadí polí, nativní validace, jediná primární akce a zachované texty.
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
  usePathname: () => "/equipment/5/edit",
  useSearchParams: () => new URLSearchParams(),
}));

import { FORM_FOCUS_CLEARANCE } from "../../_components/FormLayout";
import { EditEquipmentForm } from "./EditEquipmentForm";

const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Třída primárního tlačítka sady (podle ní se počítají červené akce). */
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";
const countOf = (haystack: string, needle: string) => haystack.split(needle).length - 1;
const screenOnly = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");

/** id všech `<input>`/`<textarea>`/spouštěčů výběru v pořadí dokumentu. */
function controlIds(markup: string): string[] {
  return [...markup.matchAll(/<(?:input|textarea|button)\b[^>]*\sid="(edit-[^"]+)"/g)].map((m) => m[1]);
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

  it("přilepená lišta akcí nezakryje pole s fokusem: formulář má odstup pro posun na fokus", () => {
    expect(manage).toMatch(/<form\b[^>]*class="[^"]*\[&amp;_:is\(input,textarea,select,button,a\)\]:scroll-mb-24/);
    expect(manage).toContain(FORM_FOCUS_CLEARANCE.replace(/&/g, "&amp;"));
    expect(manage).toContain('data-form-actions=""');
  });
});
