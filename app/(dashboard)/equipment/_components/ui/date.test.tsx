import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { dateToIso, formatCzDate, isoToDate, parseCzDate } from "./date-cz";
import {
  commitDateText,
  czWeekdayName,
  DateCalendar,
  DateInput,
  DateMessage,
  dateMessage,
  dayPickerConfig,
  decideDateKey,
  INVALID_DATE_MESSAGE,
  REQUIRED_DATE_MESSAGE,
  textForValue,
} from "./DateInput";
import { Field, FieldError } from "./Field";

/**
 * Český výběr data (DateInput) a formát data (date-cz) sady modulu Majetek.
 *
 * Vitest běží v prostředí node bez jsdom: kontrolují se čisté funkce (parsování, formát, klávesy,
 * nastavení kalendáře, hlášky) a zavřený stav přes renderToStaticMarkup. Psaní, Tab a výběr dne
 * v kalendáři testuje Playwright v e2e/majetek-ui.spec.ts (blok „DateInput“).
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

/** Viditelné textové pole (jediné `type="text"`). */
const textInput = (markup: string) => tagWith(markup, 'type="text"');

describe("parseCzDate", () => {
  it("přijímá zápis s mezerami, bez mezer i s úvodními nulami", () => {
    expect(parseCzDate("1. 10. 2026")).toBe("2026-10-01");
    expect(parseCzDate("1.10.2026")).toBe("2026-10-01");
    expect(parseCzDate("01.10.2026")).toBe("2026-10-01");
    expect(parseCzDate("  30. 9. 2026 ")).toBe("2026-09-30");
  });

  it("neexistující den je neplatný", () => {
    expect(parseCzDate("31. 2. 2026")).toBeNull();
    expect(parseCzDate("29. 2. 2026")).toBeNull();
    expect(parseCzDate("31. 4. 2026")).toBeNull();
    expect(parseCzDate("0. 1. 2026")).toBeNull();
    expect(parseCzDate("1. 13. 2026")).toBeNull();
  });

  it("přestupný rok má 29. února", () => {
    expect(parseCzDate("29. 2. 2028")).toBe("2028-02-29");
  });

  it("pole očekává český zápis: ISO, dvoumístný rok, prázdno a text jsou neplatné", () => {
    expect(parseCzDate("2026-10-01")).toBeNull();
    expect(parseCzDate("1. 10. 26")).toBeNull();
    expect(parseCzDate("1. 10.")).toBeNull();
    expect(parseCzDate("")).toBeNull();
    expect(parseCzDate("zítra")).toBeNull();
  });
});

describe("formatCzDate", () => {
  it("ISO datum zapíše česky bez úvodních nul", () => {
    expect(formatCzDate("2026-09-30")).toBe("30. 9. 2026");
    expect(formatCzDate("2026-10-01")).toBe("1. 10. 2026");
  });

  it("prázdná nebo neplatná hodnota je prázdný text", () => {
    expect(formatCzDate("")).toBe("");
    expect(formatCzDate("2026-02-31")).toBe("");
    expect(formatCzDate("nesmysl")).toBe("");
  });

  it("formát a parsování jsou navzájem inverzní", () => {
    for (const iso of ["2026-01-01", "2026-12-31", "2028-02-29", "1999-07-04"]) {
      expect(parseCzDate(formatCzDate(iso))).toBe(iso);
    }
  });
});

describe("isoToDate / dateToIso", () => {
  it("převádí v místním čase (bez posunu o den kvůli UTC)", () => {
    const d = isoToDate("2026-10-01");
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(9);
    expect(d?.getDate()).toBe(1);
    expect(dateToIso(new Date(2026, 8, 30, 23, 59))).toBe("2026-09-30");
  });

  it("prázdná nebo neplatná hodnota nemá datum", () => {
    expect(isoToDate("")).toBeUndefined();
    expect(isoToDate("2026-02-31")).toBeUndefined();
  });
});

describe("commitDateText (potvrzení zápisu Tabem nebo Enterem)", () => {
  it("platný zápis dá ISO hodnotu a sjednotí text", () => {
    expect(commitDateText("1.10.2026")).toEqual({ iso: "2026-10-01", text: "1. 10. 2026", invalid: false });
  });

  it("prázdné pole je prázdná hodnota bez chyby", () => {
    expect(commitDateText("   ")).toEqual({ iso: "", text: "", invalid: false });
  });

  it("neplatný zápis dá prázdnou hodnotu (jako nativní pole) a text nechá k opravě", () => {
    expect(commitDateText("31.2.2026")).toEqual({ iso: "", text: "31.2.2026", invalid: true });
  });
});

describe("textForValue (text pole po změně hodnoty zvenku)", () => {
  it("text, který už hodnotu vyjadřuje, zůstane (i rozepsaný jinak)", () => {
    expect(textForValue("1.10.2026", "2026-10-01")).toBe("1.10.2026");
  });

  it("neplatný text u prázdné hodnoty zůstane k opravě", () => {
    expect(textForValue("31.2.2026", "")).toBe("31.2.2026");
  });

  it("jinak se text nastaví podle hodnoty (výběr z kalendáře, vynulování formuláře)", () => {
    expect(textForValue("1. 10. 2026", "2026-09-30")).toBe("30. 9. 2026");
    expect(textForValue("1. 10. 2026", "")).toBe("");
  });
});

describe("decideDateKey", () => {
  const key = (k: string, mods: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) =>
    decideDateKey({ key: k, altKey: false, ctrlKey: false, metaKey: false, ...mods });

  it("šipka dolů (i s Alt, jako u nativního pole) otevře kalendář", () => {
    expect(key("ArrowDown")).toBe("open");
    expect(key("ArrowDown", { altKey: true })).toBe("open");
  });

  it("Enter potvrdí zápis", () => {
    expect(key("Enter")).toBe("commit");
  });

  it("Ctrl/Meta kombinace a ostatní klávesy nic (Ctrl+K patří globálnímu hledání)", () => {
    expect(key("ArrowDown", { ctrlKey: true })).toBe("none");
    expect(key("ArrowDown", { metaKey: true })).toBe("none");
    expect(key("k", { ctrlKey: true })).toBe("none");
    expect(key("1")).toBe("none");
    expect(key("Tab")).toBe("none");
  });
});

describe("dayPickerConfig (nastavení react-day-picker)", () => {
  const today = new Date(2026, 11, 12);

  it("česky a týden od pondělí", () => {
    const config = dayPickerConfig({ value: "", today });
    expect(config.locale.code).toBe("cs");
    expect(config.weekStartsOn).toBe(1);
    expect(config.locale.labels?.labelNext).toBe("Přejít na další měsíc");
  });

  it("vybraný den a měsíc podle hodnoty", () => {
    const config = dayPickerConfig({ value: "2026-09-30", today });
    expect(config.selected && dateToIso(config.selected)).toBe("2026-09-30");
    expect(config.defaultMonth && dateToIso(config.defaultMonth)).toBe("2026-09-30");
  });

  it("bez hodnoty otevře dnešní měsíc a nic není vybrané", () => {
    const config = dayPickerConfig({ value: "", today });
    expect(config.selected).toBeUndefined();
    expect(config.defaultMonth && dateToIso(config.defaultMonth)).toBe("2026-12-12");
  });

  it("min a max zakážou dny mimo rozsah; dnešek za max otevře měsíc max", () => {
    const config = dayPickerConfig({ value: "", min: "2026-01-01", max: "2026-10-15", today });
    expect(config.disabled).toHaveLength(2);
    const [before, after] = config.disabled as [{ before: Date }, { after: Date }];
    expect(dateToIso(before.before)).toBe("2026-01-01");
    expect(dateToIso(after.after)).toBe("2026-10-15");
    expect(config.defaultMonth && dateToIso(config.defaultMonth)).toBe("2026-10-15");
  });

  it("bez min a max žádný den zakázaný není", () => {
    expect(dayPickerConfig({ value: "", today }).disabled).toEqual([]);
  });

  it("popisek dne v týdnu pro čtečky je celý český název (labelWeekday)", () => {
    // 5. 10. 2026 je pondělí
    const names = Array.from({ length: 7 }, (_, i) => czWeekdayName(new Date(2026, 9, 5 + i)));
    expect(names).toEqual(["pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota", "neděle"]);
    expect(dayPickerConfig({ value: "", today }).labels.labelWeekday(new Date(2026, 9, 5))).toBe("pondělí");
  });
});

describe("DateCalendar (kalendář v plovoucí vrstvě)", () => {
  const html = renderToStaticMarkup(
    <DateCalendar config={dayPickerConfig({ value: "2026-10-05", today: new Date(2026, 11, 12) })} onSelect={() => {}} />,
  );
  const headers = [...html.matchAll(/<th\b([^>]*)>([^<]*)<\/th>/g)].map((m) => ({ attrs: m[1], text: m[2] }));

  it("záhlaví dnů je přístupné (thead bez aria-hidden), takže čtečka i getByRole(columnheader) ho najdou", () => {
    expect(html).toMatch(/<thead><tr[^>]*><th /);
  });

  it("sloupce začínají pondělím: viditelná zkratka „po“ a aria-label s celým názvem", () => {
    expect(headers).toHaveLength(7);
    expect(headers[0].text).toBe("po");
    expect(headers[0].attrs).toContain('aria-label="pondělí"');
    expect(headers[6].text).toBe("ne");
    expect(headers[6].attrs).toContain('aria-label="neděle"');
  });
});

describe("hlášky DateInput", () => {
  it("texty hlášek", () => {
    expect(REQUIRED_DATE_MESSAGE).toBe("Vyplňte datum.");
    expect(INVALID_DATE_MESSAGE).toBe("Zadejte datum ve tvaru 1. 10. 2026.");
  });

  it("neplatný zápis má přednost před prázdným povinným polem", () => {
    expect(dateMessage({ textInvalid: true, requiredMissing: true, fieldHasError: false })).toBe(INVALID_DATE_MESSAGE);
    expect(dateMessage({ textInvalid: false, requiredMissing: true, fieldHasError: false })).toBe(REQUIRED_DATE_MESSAGE);
    expect(dateMessage({ textInvalid: false, requiredMissing: false, fieldHasError: false })).toBeNull();
  });

  it("s chybou z obalujícího Field se vlastní hláška nekreslí (žádné opakování)", () => {
    expect(dateMessage({ textInvalid: true, requiredMissing: false, fieldHasError: true })).toBeNull();
    expect(dateMessage({ textInvalid: false, requiredMissing: true, fieldHasError: true })).toBeNull();
  });

  it("DateMessage je FieldError: role=alert, id a vzhled chyby u pole", () => {
    const markup = html(<DateMessage id="f-date-date-error">{INVALID_DATE_MESSAGE}</DateMessage>);
    expect(attrOf(tagWith(markup, "<p"), "role")).toBe("alert");
    expect(markup).toBe(html(<FieldError id="f-date-date-error" className="mt-1.5">{INVALID_DATE_MESSAGE}</FieldError>));
  });
});

describe("DateInput (zavřený stav)", () => {
  it("viditelné pole ukazuje český zápis, skryté pole s name nese ISO hodnotu", () => {
    const markup = html(<DateInput value="2026-09-30" onChange={noop} name="in_service_date" />);
    const visible = textInput(markup);
    expect(attrOf(visible, "value")).toBe("30. 9. 2026");
    expect(attrOf(visible, "name")).toBeUndefined();
    const hidden = tagWith(markup, 'name="in_service_date"');
    expect(attrOf(hidden, "type")).toBe("hidden");
    expect(attrOf(hidden, "value")).toBe("2026-09-30");
  });

  it("prázdná hodnota: prázdné pole i skryté pole (jako nativní input type=date)", () => {
    const markup = html(<DateInput value="" onChange={noop} name="warranty_until" />);
    expect(attrOf(textInput(markup), "value")).toBe("");
    expect(attrOf(tagWith(markup, 'name="warranty_until"'), "value")).toBe("");
  });

  it("bez name se skryté pole nekreslí", () => {
    const markup = html(<DateInput value="2026-09-30" onChange={noop} />);
    expect(markup).not.toContain('type="hidden"');
  });

  it("disabled vypne pole, tlačítko kalendáře i skryté pole (neodešle se)", () => {
    const markup = html(<DateInput value="2026-09-30" onChange={noop} name="d" disabled />);
    expect(textInput(markup)).toContain('disabled=""');
    expect(tagWith(markup, "<button")).toContain('disabled=""');
    expect(tagWith(markup, 'name="d"')).toContain('disabled=""');
  });

  it("tlačítko otevře kalendář: popisek, typ button a vazba na dialog", () => {
    const button = tagWith(html(<DateInput value="" onChange={noop} />), "<button");
    expect(attrOf(button, "type")).toBe("button");
    expect(attrOf(button, "aria-label")).toBe("Otevřít kalendář");
    expect(attrOf(button, "aria-haspopup")).toBe("dialog");
    expect(attrOf(button, "aria-expanded")).toBe("false");
  });

  it("předá id, aria-describedby a invalid na textové pole", () => {
    const markup = html(<DateInput value="" onChange={noop} id="eq-date" aria-describedby="eq-date-help" invalid />);
    const visible = textInput(markup);
    expect(attrOf(visible, "id")).toBe("eq-date");
    expect(attrOf(visible, "aria-describedby")).toBe("eq-date-help");
    expect(attrOf(visible, "aria-invalid")).toBe("true");
  });

  it("required dá textovému poli nativní required (prázdné pole zastaví odeslání)", () => {
    const visible = textInput(html(<DateInput value="" onChange={noop} required />));
    expect(visible).toContain('required=""');
  });

  it("ve Field dostane id={htmlFor} a propojení s chybou (jako Input)", () => {
    const markup = html(
      <Field label="Datum pořízení" htmlFor="f-date" error="Vyplňte datum pořízení" required>
        <DateInput value="" onChange={noop} />
      </Field>,
    );
    const visible = textInput(markup);
    expect(attrOf(visible, "id")).toBe("f-date");
    expect(attrOf(visible, "aria-describedby")).toBe("f-date-error");
    expect(attrOf(visible, "aria-invalid")).toBe("true");
    expect(attrOf(visible, "aria-required")).toBe("true");
    // Hláška je jen jedna (z Field), DateInput svou nepřidává.
    expect(markup.match(/role="alert"/g)).toHaveLength(1);
  });

  it("v zavřeném stavu není vlastní hláška ani kalendář", () => {
    const markup = html(<DateInput value="" onChange={noop} required />);
    expect(markup).not.toContain('role="alert"');
    expect(markup).not.toContain('role="grid"');
  });
});
