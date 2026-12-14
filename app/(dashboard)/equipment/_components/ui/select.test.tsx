import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EquipmentFilterCombobox, normalizeEquipmentSearch } from "../EquipmentFilterCombobox";
import { Field, FieldError } from "./Field";
import {
  claimInvalidFocus,
  decideTriggerKey,
  filterSelectOptions,
  findThemeContainer,
  groupSelectOptions,
  REQUIRED_SELECT_MESSAGE,
  requiredMessageId,
  Select,
  selectChange,
  SelectRequiredMessage,
  selectSizeClasses,
  TYPEAHEAD_RESET_MS,
  type SelectOption,
} from "./Select";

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

  it("aria-required dá povinnost jen čtečce: bez kontrolního pole a bez hlášky", () => {
    const markup = html(<Select options={ROOMS} value="" onChange={noop} aria-required id="f-approver" />);
    expect(attrOf(tagWith(markup, "<button"), "aria-required")).toBe("true");
    expect(markup).not.toContain('required=""');
    expect(markup.match(/<input/g)).toBeNull();
    expect(markup).not.toContain(REQUIRED_SELECT_MESSAGE);
    // Bez aria-required ani required spouštěč povinnost nehlásí.
    const plain = html(<Select options={ROOMS} value="" onChange={noop} />);
    expect(attrOf(tagWith(plain, "<button"), "aria-required")).toBeUndefined();
  });

  it("vzhled jen z proměnných --mj-*: žádné dark: ani focus:ring", () => {
    const markup = html(<Select options={ROOMS} value="2015" onChange={noop} invalid />);
    expect(markup).not.toMatch(/\bdark:/);
    expect(markup).not.toMatch(/focus:ring/);
    expect(markup).toContain("var(--mj-");
  });
});

describe("Select: hodnota mimo volby (kolo oprav 1)", () => {
  it("s allLabel ukáže allLabel (jako dřívější EquipmentFilterCombobox)", () => {
    const markup = html(<Select options={ROOMS} value="9999" onChange={noop} allLabel="Vše" placeholder="Vyberte" />);
    expect(triggerText(markup)).toBe("Vše");
  });

  it("bez allLabel ukáže placeholder", () => {
    const markup = html(<Select options={ROOMS} value="9999" onChange={noop} placeholder="Vyberte" />);
    expect(triggerText(markup)).toBe("Vyberte");
  });
});

describe("decideTriggerKey (klávesy na zavřeném spouštěči)", () => {
  const OPTS = [
    { value: "", label: "Vše" },
    { value: "k", label: "Kancelář" },
    { value: "k2", label: "Kuchyňka" },
    { value: "n", label: "Nářadí" },
    { value: "x", label: "Nástroje", disabled: true },
    { value: "s", label: "Sklad" },
  ];
  const base = { ctrlKey: false, metaKey: false, altKey: false, options: OPTS, value: "", buffer: "", lastTypedAt: 0, now: 10_000 };

  it("šipka dolů/nahoru seznam otevře bez dotazu", () => {
    expect(decideTriggerKey({ ...base, key: "ArrowDown", searchable: true })).toEqual({ type: "open", query: "" });
    expect(decideTriggerKey({ ...base, key: "ArrowUp", searchable: false })).toEqual({ type: "open", query: "" });
  });

  it("s Ctrl/Meta/Alt nic nedělá (globální Ctrl+K zůstává)", () => {
    for (const mod of ["ctrlKey", "metaKey", "altKey"] as const) {
      expect(decideTriggerKey({ ...base, [mod]: true, key: "k", searchable: true })).toEqual({ type: "none" });
      expect(decideTriggerKey({ ...base, [mod]: true, key: "k", searchable: false })).toEqual({ type: "none" });
    }
  });

  it("mezera, Enter, Tab a jiné netisknutelné klávesy nechá výchozímu chování tlačítka", () => {
    for (const key of [" ", "Enter", "Tab", "Escape", "Shift", "F5"]) {
      expect(decideTriggerKey({ ...base, key, searchable: true })).toEqual({ type: "none" });
    }
  });

  it("s hledáním tisknutelný znak otevře seznam a vloží znak do hledání", () => {
    expect(decideTriggerKey({ ...base, key: "n", searchable: true })).toEqual({ type: "open", query: "n" });
    expect(decideTriggerKey({ ...base, key: "Ř", searchable: true })).toEqual({ type: "open", query: "Ř" });
  });

  it("bez hledání vybere první volbu, jejíž popisek začíná napsaným (bez diakritiky)", () => {
    expect(decideTriggerKey({ ...base, key: "n", searchable: false })).toEqual({ type: "select", value: "n", buffer: "n" });
    expect(decideTriggerKey({ ...base, key: "s", searchable: false })).toEqual({ type: "select", value: "s", buffer: "s" });
  });

  it("předpona se skládá z rychle za sebou psaných znaků a po prodlevě se vynuluje", () => {
    const within = { ...base, buffer: "k", lastTypedAt: base.now - 100 };
    expect(decideTriggerKey({ ...within, key: "u", searchable: false })).toEqual({ type: "select", value: "k2", buffer: "ku" });
    const after = { ...base, buffer: "k", lastTypedAt: base.now - TYPEAHEAD_RESET_MS - 1 };
    expect(decideTriggerKey({ ...after, key: "s", searchable: false })).toEqual({ type: "select", value: "s", buffer: "s" });
    expect(TYPEAHEAD_RESET_MS).toBe(700);
  });

  it("opakované stisknutí stejného znaku přejde na další volbu s tím písmenem (jako nativní select)", () => {
    const again = { ...base, value: "k", buffer: "k", lastTypedAt: base.now - 100 };
    expect(decideTriggerKey({ ...again, key: "k", searchable: false })).toEqual({ type: "select", value: "k2", buffer: "kk" });
    const wrap = { ...base, value: "k2", buffer: "kk", lastTypedAt: base.now - 100 };
    expect(decideTriggerKey({ ...wrap, key: "k", searchable: false })).toEqual({ type: "select", value: "k", buffer: "kkk" });
  });

  it("jeden znak po prodlevě hledá od volby za aktuální a na konci pokračuje od začátku (jako nativní select)", () => {
    const later = { ...base, buffer: "k", lastTypedAt: base.now - TYPEAHEAD_RESET_MS - 1 };
    expect(decideTriggerKey({ ...later, value: "k", key: "k", searchable: false })).toEqual({ type: "select", value: "k2", buffer: "k" });
    expect(decideTriggerKey({ ...later, value: "k2", key: "k", searchable: false })).toEqual({ type: "select", value: "k", buffer: "k" });
    // hledá se od pozice aktuální volby v celém seznamu, ne od první shody
    expect(decideTriggerKey({ ...later, value: "n", key: "k", searchable: false })).toEqual({ type: "select", value: "k", buffer: "k" });
    const mixed = [
      { value: "a", label: "Kancelář" },
      { value: "b", label: "Nářadí" },
      { value: "c", label: "Kuchyňka" },
    ];
    expect(decideTriggerKey({ ...later, options: mixed, value: "b", key: "k", searchable: false })).toEqual({
      type: "select",
      value: "c",
      buffer: "k",
    });
  });

  it("nepřístupné volby přeskočí; bez shody nic nevybere, jen si zapamatuje předponu", () => {
    expect(decideTriggerKey({ ...base, key: "n", searchable: false, buffer: "n", lastTypedAt: base.now - 100 })).toEqual({
      type: "select",
      value: "n",
      buffer: "nn",
    });
    expect(decideTriggerKey({ ...base, key: "z", searchable: false })).toEqual({ type: "typeahead", buffer: "z" });
  });
});

describe("hláška prázdného povinného výběru (kolo oprav 2)", () => {
  it("text je „Vyberte položku ze seznamu.“", () => {
    expect(REQUIRED_SELECT_MESSAGE).toBe("Vyberte položku ze seznamu.");
  });

  it("vykreslí se, jen když výběr chybí a Field nemá vlastní chybu", () => {
    expect(requiredMessageId({ missing: true, fieldHasError: false, baseId: "f-room" })).toBe("f-room-required");
    expect(requiredMessageId({ missing: true, fieldHasError: true, baseId: "f-room" })).toBeNull();
    expect(requiredMessageId({ missing: false, fieldHasError: false, baseId: "f-room" })).toBeNull();
  });

  it("SelectRequiredMessage je FieldError: role=alert, id, text a vzhled chyby u pole", () => {
    const markup = html(<SelectRequiredMessage id="f-room-required" />);
    const p = tagWith(markup, "<p");
    expect(attrOf(p, "role")).toBe("alert");
    expect(attrOf(p, "id")).toBe("f-room-required");
    expect(markup).toContain("Vyberte položku ze seznamu.");
    expect(markup).toBe(html(<FieldError id="f-room-required" className="mt-1.5">{REQUIRED_SELECT_MESSAGE}</FieldError>));
  });

  it("ve výchozím (neodeslaném) stavu se hláška nevykreslí a spouštěč na ni neodkazuje", () => {
    const markup = html(<Select options={ROOMS} value="" onChange={noop} name="room_id" required id="room" />);
    expect(markup).not.toContain("Vyberte položku ze seznamu.");
    expect(attrOf(tagWith(markup, "<button"), "aria-describedby")).toBeUndefined();
  });
});

describe("claimInvalidFocus (fokus po neplatném odeslání)", () => {
  it("fokus si v jednom odeslání vezme jen první neplatný výběr formuláře", () => {
    const claimed = new WeakSet<object>();
    const form = {};
    expect(claimInvalidFocus(claimed, form)).toBe(true);
    expect(claimInvalidFocus(claimed, form)).toBe(false);
    expect(claimInvalidFocus(claimed, {})).toBe(true);
  });

  it("pole mimo formulář si fokus vezme vždy", () => {
    const claimed = new WeakSet<object>();
    expect(claimInvalidFocus(claimed, null)).toBe(true);
    expect(claimInvalidFocus(claimed, null)).toBe(true);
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

describe("selectChange (hlásit změnu jen při jiné hodnotě, jako nativní select)", () => {
  it("opětovný výběr stejné hodnoty změnu nehlásí", () => {
    expect(selectChange("5", "5")).toBeNull();
    expect(selectChange("", "")).toBeNull();
  });

  it("jiná hodnota se nahlásí, i prázdná volba „Vše“", () => {
    expect(selectChange("7", "5")).toBe("7");
    expect(selectChange("", "5")).toBe("");
    expect(selectChange("5", "")).toBe("5");
  });
});

describe("Select size=\"lg\" (terénní obrazovky, Task 12)", () => {
  const classOf = (markup: string) => tagWith(markup, "<button").match(/\sclass="([^"]*)"/)![1].split(/\s+/);
  const opts: SelectOption[] = [{ value: "1", label: "A-1 – Sklad" }];

  it("výchozí md: spouštěč 36 px a písmo 15 px jako dřív", () => {
    const cls = classOf(html(<Select options={opts} value="" onChange={noop} allLabel="— Vyberte —" />));
    expect(cls).toEqual(expect.arrayContaining(["h-9", "text-[15px]", "border", "border-[color:var(--mj-line-strong)]"]));
    expect(cls).not.toContain("h-12");
  });

  it("md na telefonu: spouštěč 16 px (iOS nepřiblíží), výška řádku 22 px zůstane i v neplatném stavu", () => {
    for (const invalid of [false, true]) {
      const cls = classOf(html(<Select options={opts} value="" onChange={noop} allLabel="— Vyberte —" invalid={invalid} />));
      expect(cls).toEqual(expect.arrayContaining(["text-[15px]", "max-sm:text-[16px]", "leading-[22px]"]));
    }
    const md = selectSizeClasses("md");
    expect(md.trigger.split(" ")).toEqual(["h-9", "text-[15px]", "leading-[22px]", "max-sm:text-[16px]"]);
    expect(md.search.split(" ")).toEqual(["h-9", "text-[14px]", "max-sm:text-[16px]"]);
  });

  it("lg: spouštěč 48 px, linka 2 px v barvě textu a písmo 16 px", () => {
    const cls = classOf(html(<Select options={opts} value="" onChange={noop} allLabel="— Vyberte —" size="lg" />));
    expect(cls).toEqual(expect.arrayContaining(["h-12", "border-2", "text-[16px]", "leading-[22px]", "border-[color:var(--mj-ink)]"]));
    expect(cls).not.toContain("h-9");
    expect(cls).not.toContain("text-[15px]");
    expect(cls).not.toContain("border-[color:var(--mj-line-strong)]");
  });

  it("lg i v neplatném stavu ukáže linku chyby (ne barvu textu)", () => {
    const cls = classOf(html(<Select options={opts} value="" onChange={noop} size="lg" invalid />));
    expect(cls).toContain("border-[color:var(--mj-danger)]");
    expect(cls).not.toContain("border-[color:var(--mj-ink)]");
  });

  it("lg: hledání 16 px (iOS nepřiblíží stránku) a volby s dotykovým cílem 44 px", () => {
    const lg = selectSizeClasses("lg");
    expect(lg.search.split(" ")).toContain("text-[16px]");
    expect(lg.item.split(" ")).toEqual(expect.arrayContaining(["min-h-11", "text-[16px]"]));
    const md = selectSizeClasses("md");
    expect(md.search.split(" ")).toEqual(expect.arrayContaining(["h-9", "text-[14px]"]));
    expect(md.item).toBe("py-1.5");
  });
});
