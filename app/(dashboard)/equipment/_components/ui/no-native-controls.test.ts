import { createHash } from "crypto";
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

/**
 * Strážní test: modul Majetek nepoužívá nativní `<select>` ani `<input type="date">`.
 *
 * Výběry a kalendáře jdou přes sadu modulu (`Select`, `DateInput`), aby vypadaly a ovládaly se
 * všude stejně (téma `--mj-*`, tmavý režim, klávesnice, české datum). Kontroluje se kód bez komentářů
 * (dokumentace sady nativní prvky zmiňuje), testy `*.test.tsx` se neprocházejí.
 */

const ROOT = path.resolve(__dirname, "..", "..", "..", "..", "..");
const SCANNED_DIRS = ["app/(dashboard)/equipment", "app/(dashboard)/q", "app/public/equipment-request"];

const NATIVE_SELECT = /<select[\s>/]/;
const NATIVE_DATE = /type=\{?\s*["'`]date["'`]\s*\}?/;

function listTsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listTsx(full));
    else if (entry.endsWith(".tsx") && !entry.endsWith(".test.tsx")) out.push(full);
  }
  return out;
}

/** Kód bez blokových (`/* … *\/`, i JSX `{/* … *\/}`) a celořádkových (`// …`) komentářů. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function findNativeControls(source: string): string[] {
  const code = stripComments(source);
  const found: string[] = [];
  if (NATIVE_SELECT.test(code)) found.push("<select>");
  if (NATIVE_DATE.test(code)) found.push('type="date"');
  return found;
}

describe("stripComments / findNativeControls", () => {
  it("najde nativní select a datum v kódu", () => {
    expect(findNativeControls('<select name="x">')).toEqual(["<select>"]);
    expect(findNativeControls("<select\n  name='x'>")).toEqual(["<select>"]);
    expect(findNativeControls('<input type="date" />')).toEqual(['type="date"']);
    expect(findNativeControls("<input type={'date'} />")).toEqual(['type="date"']);
  });

  it("ignoruje komentáře a podobné názvy", () => {
    expect(findNativeControls('/** náhrada nativního `<select>` a `<input type="date">` */')).toEqual([]);
    expect(findNativeControls('{/* <select name="x"> */}')).toEqual([]);
    expect(findNativeControls('  // <select name="x">')).toEqual([]);
    expect(findNativeControls('<Select name="x" /> <DateInput name="d" /> <input type="datetime-local" />')).toEqual([]);
  });
});

describe("modul Majetek bez nativních výběrů a kalendářů", () => {
  it("žádný soubor *.tsx v modulu neobsahuje <select> ani type=\"date\"", () => {
    const offenders: string[] = [];
    for (const dir of SCANNED_DIRS) {
      for (const file of listTsx(path.join(ROOT, dir))) {
        const found = findNativeControls(readFileSync(file, "utf8"));
        if (found.length > 0) offenders.push(`${path.relative(ROOT, file)} (${found.join(", ")})`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("tištěný protokol se nemění (Task 13)", () => {
  /**
   * SHA-256 souboru `protokol/protocol-print.css` ve výchozím commitu plánu redesignu (ac651ac).
   * Vytištěné protokoly se redesignem nemění; jakákoli úprava stylu listu tento test rozbije.
   */
  const PROTOCOL_PRINT_CSS_SHA256 = "8a5c2d6e053d3a1d3bebbeed9fa1908469e2517350adfb2d27c44d2200e4930e";

  it("protokol/protocol-print.css má stejný SHA-256 jako ve výchozím commitu plánu", () => {
    const css = readFileSync(path.join(ROOT, "app/(dashboard)/equipment/protokol/protocol-print.css"));
    expect(createHash("sha256").update(css).digest("hex")).toBe(PROTOCOL_PRINT_CSS_SHA256);
  });
});
