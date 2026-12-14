import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Veřejná stránka požadavku na techniku (Task 16): téma a prvky sady modulu, rozvržení, pole, validace
 * (nativní `required` / `maxLength` / typy), texty a odeslání beze změny. Stránka je mimo layout modulu
 * a používají ji i lidé bez účtu IGIS. Přihlášení je podvržené.
 */

const session = vi.hoisted(() => ({ current: null as null | { user: { id: string } } }));
vi.mock("@/auth", () => ({ auth: async () => session.current }));
vi.mock("@/app/(dashboard)/equipment/_theme/fonts", () => ({ majetekFontClass: "mj-fonts" }));

import PublicEquipmentRequestPage from "./page";
import { PublicEquipmentRequestForm } from "./PublicEquipmentRequestForm";
import { PUBLIC_REQUEST_HONEYPOT_FIELD } from "@/lib/equipment/public-request-validation";

const renderPage = async () => renderToStaticMarkup((await PublicEquipmentRequestPage()) as ReactElement);
const inputOf = (markup: string, id: string) => markup.match(new RegExp(`<(?:input|textarea)[^>]*id="${id}"[^>]*>`))?.[0] ?? "";

describe("veřejná stránka — obal a nadpis", () => {
  it("obal modulu bez vlastního pozadí, nadpis a podtitul beze změny textu", async () => {
    session.current = null;
    const out = await renderPage();
    expect(out).toMatch(/^<div data-module="majetek" class="mj-fonts">/);
    expect(out).toMatch(/<h1[^>]*>.*Požadavek na techniku<\/h1>/);
    expect(out).toContain("Vyplňte formulář pro požadavek na nové technické vybavení");
    // tokeny --mj-* (následují tmavý režim IGIS), žádné vynucené světlé schéma (R21)
    expect(out).toContain("text-[var(--mj-ink)]");
    expect(out).not.toContain("color-scheme");
    expect(out).not.toContain("data-module-variant");
  });

  it("odkaz na interní stránku jen pro přihlášené", async () => {
    session.current = null;
    expect(await renderPage()).not.toContain('href="/pozadavky"');
    session.current = { user: { id: "1" } };
    const out = await renderPage();
    expect(out).toMatch(/<div role="status"[^>]*>[\s\S]*Jste přihlášeni\./);
    expect(out).toMatch(/<a [^>]*href="\/pozadavky"[^>]*>interní stránku IT požadavků<\/a>/);
  });
});

describe("formulář — pole a validace beze změny", () => {
  const out = renderToStaticMarkup(<PublicEquipmentRequestForm />);

  it.each([
    ["public-request-name", "Jméno", 'type="text"', "100", true],
    ["public-request-email", "E-mail", 'type="email"', "100", true],
    ["public-request-phone", "Telefon", 'type="tel"', "20", false],
    ["public-request-department", "Oddělení", 'type="text"', "100", false],
    ["public-request-position", "Pozice", 'type="text"', "100", false],
    ["public-request-equipment-type", "Typ vybavení", 'type="text"', "100", true],
  ] as const)("%s: popisek %s propojený, typ, maxLength, required", (id, label, type, max, required) => {
    expect(out).toMatch(new RegExp(`<label for="${id}"[^>]*>${label}(<span aria-hidden="true"[^>]*>\\*</span>)?</label>`));
    const input = inputOf(out, id);
    expect(input).toContain(type);
    expect(input).toContain(`maxLength="${max}"`);
    expect(input.includes('required=""')).toBe(required);
    expect(input).toContain("bg-[var(--mj-surface-raised)]");
  });

  it("povinná pole mají hvězdičku v popisku (jako dřív „Jméno *“)", () => {
    for (const id of ["public-request-name", "public-request-email", "public-request-equipment-type", "public-request-description"]) {
      expect(out).toMatch(new RegExp(`<label for="${id}"[^>]*>[^<]+<span aria-hidden="true"[^>]*>\\*</span></label>`));
    }
  });

  it("Typ vybavení má nápovědu v placeholderu, Popis je textarea (4 řádky, max 5000, povinná)", () => {
    expect(inputOf(out, "public-request-equipment-type")).toContain('placeholder="např. notebook, monitor"');
    const desc = inputOf(out, "public-request-description");
    expect(desc).toMatch(/^<textarea/);
    expect(desc).toContain('rows="4"');
    expect(desc).toContain('maxLength="5000"');
    expect(desc).toContain('required=""');
  });

  it("Priorita: výběr sady s popiskem, výchozí Střední", () => {
    expect(out).toMatch(/<label for="public-request-priority"[^>]*>Priorita<\/label>/);
    expect(out).toMatch(/<button[^>]*role="combobox"[^>]*id="public-request-priority"[^>]*>[\s\S]*?Střední/);
  });

  it("past na roboty zůstává skrytá a mimo pořadí Tabu", () => {
    const trap = out.match(new RegExp(`<input[^>]*name="${PUBLIC_REQUEST_HONEYPOT_FIELD}"[^>]*>`))?.[0] ?? "";
    expect(trap).toContain('tabindex="-1"');
    expect(trap).toContain('aria-hidden="true"');
    expect(trap).toContain('class="hidden"');
  });

  it("jediná hlavní (červená) akce je Odeslat požadavek, type=submit", () => {
    const submit = out.match(/<button type="submit"[^>]*>[^<]*<\/button>/)?.[0] ?? "";
    expect(submit).toContain(">Odeslat požadavek<");
    expect(submit).toContain("--mj-action,var(--mj-primary)");
    expect(out.match(/bg-\[var\(--mj-action,var\(--mj-primary\)\)\]/g)?.length).toBe(1);
  });

  it("formulář je karta s linkou bez stínu, žádné hlášky před odesláním", () => {
    expect(out).toMatch(/<form class="[^"]*border-\[color:var\(--mj-line\)\][^"]*bg-\[var\(--mj-surface-raised\)\]/);
    expect(out).not.toContain("shadow");
    expect(out).not.toContain('role="alert"');
  });
});
