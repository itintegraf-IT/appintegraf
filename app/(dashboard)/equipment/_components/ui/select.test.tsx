import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EquipmentFilterCombobox, normalizeEquipmentSearch } from "../EquipmentFilterCombobox";
import { Field } from "./Field";
import { filterSelectOptions, findThemeContainer, groupSelectOptions, Select, type SelectOption } from "./Select";

/**
 * Výběr s vyhledáváním (Select) sady modulu Majetek.
 *
 * Vitest běží v prostředí node bez jsdom: kontroluje se zavřený stav (spouštěč, skryté pole) přes
 * renderToStaticMarkup a čistá funkce filtrování. Otevření, psaní a klávesnici testuje Playwright
 * v e2e/majetek-ui.spec.ts (blok „Select“).
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => undefined;

/** Najde první otevírací značku: podle názvu (`<button`) nebo podle atributu (`name="x"`). */
function tagWith(markup: string, attr: string): string {
  const escaped = attr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = attr.startsWith("<") ? `${escaped}(\\s[^>]*)?>` : `<[a-z]+[^>]*${escaped}[^>]*>`;
  const m = markup.match(new RegExp(pattern));
  if (!m) throw new Error(`Značka s ${attr} nenalezena v: ${markup}`);
  return m[0];
}

function attrOf(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** Text uvnitř spouštěče (první <button …>…</button>), bez značek. */
function triggerText(markup: string): string {
  const m = markup.match(/<button[^>]*>([\s\S]*?)<\/button>/);
  if (!m) throw new Error(`Spouštěč nenalezen v: ${markup}`);
  return m[1].replace(/<[^>]+>/g, "").trim();
}

const ROOMS: SelectOption[] = [
  { value: "2014", label: "2014 Sklad" },
  { value: "2015", label: "2015 Kancelář" },
];

describe("Select (zavřený stav)", () => {
  it("ve spouštěči je popisek vybrané volby", () => {
    const markup = html(<Select options={ROOMS} value="2015" onChange={noop} />);
    expect(triggerText(markup)).toContain("2015 Kancelář");
  });

  it("s name vyrenderuje skryté pole s hodnotou (FormData beze změny)", () => {
    const markup = html(<Select options={ROOMS} value="2015" onChange={noop} name="room_id" />);
    const hidden = tagWith(markup, 'name="room_id"');
    expect(attrOf(hidden, "type")).toBe("hidden");
    expect(attrOf(hidden, "value")).toBe("2015");
  });

  it('s value="" a allLabel je ve spouštěči „Vše“ a skryté pole má value=""', () => {
    const markup = html(<Select options={ROOMS} value="" onChange={noop} name="room_id" allLabel="Vše" />);
    expect(triggerText(markup)).toBe("Vše");
    const hidden = tagWith(markup, 'name="room_id"');
    expect(attrOf(hidden, "value")).toBe("");
  });

  it('spouštěč je <button s aria-haspopup="listbox" a aria-expanded="false"', () => {
    const markup = html(<Select options={ROOMS} value="" onChange={noop} />);
    const button = tagWith(markup, "<button");
    expect(attrOf(button, "aria-haspopup")).toBe("listbox");
    expect(attrOf(button, "aria-expanded")).toBe("false");
    expect(attrOf(button, "type")).toBe("button");
  });

  it("bez name žádné skryté pole nevznikne", () => {
    const markup = html(<Select options={ROOMS} value="2015" onChange={noop} />);
    expect(markup).not.toContain('type="hidden"');
  });

  it("bez výběru a bez allLabel ukáže placeholder", () => {
    const markup = html(<Select options={ROOMS} value="" onChange={noop} placeholder="Vyberte místnost" />);
    expect(triggerText(markup)).toBe("Vyberte místnost");
  });

  it("předá id, aria-label, aria-describedby, disabled a invalid na spouštěč", () => {
    const markup = html(
      <Select
        options={ROOMS}
        value=""
        onChange={noop}
        id="room"
        aria-label="Místnost"
        aria-describedby="room-help"
        disabled
        invalid
      />,
    );
    const button = tagWith(markup, "<button");
    expect(attrOf(button, "id")).toBe("room");
    expect(attrOf(button, "aria-label")).toBe("Místnost");
    expect(attrOf(button, "aria-describedby")).toBe("room-help");
    expect(attrOf(button, "aria-invalid")).toBe("true");
    expect(button).toMatch(/\sdisabled=""/);
  });

  it("ve Field dostane id={htmlFor} a propojení s chybou (jako Input)", () => {
    const markup = html(
      <Field label="Místnost" htmlFor="f-room" error="Vyberte místnost" required>
        <Select options={ROOMS} value="" onChange={noop} name="room_id" />
      </Field>,
    );
    const button = tagWith(markup, "<button");
    expect(attrOf(button, "id")).toBe("f-room");
    expect(attrOf(button, "aria-describedby")).toBe("f-room-error");
    expect(attrOf(button, "aria-invalid")).toBe("true");
    expect(attrOf(button, "aria-required")).toBe("true");
  });

  it("required přidá nepojmenované kontrolní pole s nativním required (validace jako u <select required>)", () => {
    const markup = html(<Select options={ROOMS} value="" onChange={noop} name="room_id" required />);
    const proxy = tagWith(markup, " required=\"\"");
    expect(attrOf(proxy, "name")).toBeUndefined();
    expect(attrOf(proxy, "value")).toBe("");
    expect(attrOf(proxy, "tabindex")).toBe("-1");
    expect(attrOf(proxy, "aria-hidden")).toBe("true");
    expect(attrOf(tagWith(markup, "<button"), "aria-required")).toBe("true");
    // FormData nese jen skryté pole s name, kontrolní pole se neodešle
    expect(markup.match(/name="room_id"/g)).toHaveLength(1);
  });

  it("vzhled jen z proměnných --mj-*: žádné dark: ani focus:ring", () => {
    const markup = html(<Select options={ROOMS} value="2015" onChange={noop} invalid />);
    expect(markup).not.toMatch(/\bdark:/);
    expect(markup).not.toMatch(/focus:ring/);
    expect(markup).toContain("var(--mj-");
  });
});

describe("filterSelectOptions", () => {
  const options: SelectOption[] = [
    { value: "1", label: "Místnost 101", group: "Budova A" },
    { value: "2", label: "Kancelář", group: "Budova B" },
    { value: "3", label: "Ruční nářadí" },
  ];

  it('"mistnost" najde "Místnost"', () => {
    expect(filterSelectOptions(options, "mistnost").map((o) => o.value)).toEqual(["1"]);
  });

  it('"" vrátí vše', () => {
    expect(filterSelectOptions(options, "")).toEqual(options);
    expect(filterSelectOptions(options, "   ")).toEqual(options);
  });

  it("volby si zachovají skupinu", () => {
    expect(filterSelectOptions(options, "kancelar")).toEqual([{ value: "2", label: "Kancelář", group: "Budova B" }]);
  });

  it("hledá bez ohledu na velikost písmen a diakritiku i v dotazu", () => {
    expect(filterSelectOptions(options, "NÁŘA").map((o) => o.value)).toEqual(["3"]);
    expect(filterSelectOptions(options, "nara").map((o) => o.value)).toEqual(["3"]);
  });
});

describe("groupSelectOptions", () => {
  it("drží pořadí voleb a slučuje za sebou jdoucí volby stejné skupiny", () => {
    const runs = groupSelectOptions([
      { value: "", label: "Vše" },
      { value: "1", label: "A1", group: "A" },
      { value: "2", label: "A2", group: "A" },
      { value: "3", label: "B1", group: "B" },
    ]);
    expect(runs.map((r) => [r.group, r.options.map((o) => o.value)])).toEqual([
      [undefined, [""]],
      ["A", ["1", "2"]],
      ["B", ["3"]],
    ]);
  });
});

describe("findThemeContainer (kam se portáluje seznam)", () => {
  it("hledá nejbližší otevřený dialog, terénní prvek nebo obal modulu", () => {
    let selector = "";
    const found = { tagName: "DIV" } as unknown as HTMLElement;
    const el = {
      closest: (s: string) => {
        selector = s;
        return found;
      },
    } as unknown as Element;
    expect(findThemeContainer(el)).toBe(found);
    expect(selector.split(",").map((s) => s.trim())).toEqual([
      "dialog[open]",
      "[data-module-variant]",
      '[data-module="majetek"]',
    ]);
  });

  it("bez obalu (nebo bez spouštěče) vrátí null → portál do body s data-module", () => {
    expect(findThemeContainer(null)).toBeNull();
    expect(findThemeContainer({ closest: () => null } as unknown as Element)).toBeNull();
  });
});

describe("EquipmentFilterCombobox (obal nad Select)", () => {
  it("export normalizeEquipmentSearch zůstává beze změny", () => {
    expect(normalizeEquipmentSearch("  Ruční NÁŘADÍ ")).toBe("rucni naradi");
  });

  it("bez výběru ukáže výchozí „Vše“, s výběrem popisek volby; aria-label je placeholder", () => {
    const opts = [{ value: "Nářadí", label: "Nářadí" }];
    const empty = html(<EquipmentFilterCombobox options={opts} value="" onChange={noop} placeholder="Skupina…" />);
    expect(triggerText(empty)).toBe("Vše");
    expect(attrOf(tagWith(empty, "<button"), "aria-label")).toBe("Skupina…");

    const picked = html(<EquipmentFilterCombobox options={opts} value="Nářadí" onChange={noop} allLabel="Všechny" />);
    expect(triggerText(picked)).toBe("Nářadí");
    const allCustom = html(<EquipmentFilterCombobox options={opts} value="" onChange={noop} allLabel="Všechny" />);
    expect(triggerText(allCustom)).toBe("Všechny");
  });
});
