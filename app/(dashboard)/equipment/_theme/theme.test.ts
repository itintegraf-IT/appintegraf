import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

/**
 * Kontrola tématu modulu Majetek (CSS se čte jako text, bez prohlížeče).
 *
 * Hlídá:
 * - že všechna pravidla jsou omezená na modul (nic neprosákne do jiných modulů),
 * - že světlý i tmavý blok definuje všechny tokeny s hodnotami z design systému Integraf,
 * - že terénní varianta (paleta B) zůstane světlá i při zapnutém tmavém režimu,
 * - že obal modulu nemá vlastní pozadí (modul převezme pozadí IGIS), terén ano,
 * - že téma ani písma nestahují nic z Google Fonts.
 */

const THEME_DIR = __dirname;
const CSS_PATH = path.join(THEME_DIR, "majetek-theme.css");
const FONTS_TS_PATH = path.join(THEME_DIR, "fonts.ts");
const LAYOUT_PATH = path.join(THEME_DIR, "..", "layout.tsx");
const PRINT_CSS_PATH = path.join(THEME_DIR, "..", "protokol", "protocol-print.css");

const LIGHT = '[data-module="majetek"]';
const DARK = '.dark [data-module="majetek"]';
const TEREN = '[data-module-variant="teren"]';
/** Tištěný protokol (protokol/protocol-print.css): téma ho nesmí měnit na obrazovce ani v tisku. */
const PRINT = ".equipment-protocol-print";
/**
 * Vyloučení listu musí stát na cílovém prvku selektoru (poslední složený selektor): za `:not(…)` smí
 * následovat už jen pseudotřídy / pseudoelementy bez závorek (`:hover`, `::placeholder`), žádný kombinátor.
 * Jinak by `[data-module="majetek"] :not(.equipment-protocol-print *) h1` prošlo, ač zasáhne h1 v listu.
 */
const NOT_IN_PRINT = /:not\((\.equipment-protocol-print, )?\.equipment-protocol-print \*\)(::?[\w-]+)*$/;

/** Hodnoty z `project/tokens.json` design systému Integraf: [světlá, tmavá]. */
const COLOR_TOKENS: Record<string, [string, string]> = {
  "--mj-surface": ["#FDF9FA", "#1A1617"],
  "--mj-surface-raised": ["#FFFFFF", "#231F20"],
  "--mj-surface-sunken": ["#F6F2F3", "#110F0F"],
  "--mj-ink": ["#231F20", "#F6F2F3"],
  "--mj-ink-muted": ["#666263", "#A8A3A4"],
  "--mj-line": ["#E9E5E6", "#363233"],
  "--mj-line-strong": ["#837F80", "#837F80"],
  "--mj-primary": ["#D00016", "#D00016"],
  "--mj-primary-hover": ["#AD0010", "#AD0010"],
  "--mj-primary-text": ["#D00016", "#FE7367"],
  "--mj-on-primary": ["#FFFFFF", "#FFFFFF"],
  "--mj-primary-soft": ["#FEF4F3", "#351C1A"],
  "--mj-success": ["#016E30", "#67D283"],
  "--mj-success-soft": ["#EBFAED", "#15301B"],
  "--mj-warning": ["#7E4F04", "#EEB154"],
  "--mj-warning-soft": ["#FEF3E7", "#37250E"],
  "--mj-danger": ["#AD0010", "#FE8B83"],
  "--mj-danger-soft": ["#FEF4F3", "#431614"],
  "--mj-info": ["#035F97", "#7FBEF3"],
  "--mj-info-soft": ["#EEF6FE", "#112B40"],
  "--mj-focus": ["#231F20", "#F6F2F3"],
  "--mj-shadow-pop": [
    "0 4px 16px rgba(35, 31, 32, 0.12), 0 1px 3px rgba(35, 31, 32, 0.08)",
    "0 4px 16px rgba(0, 0, 0, 0.45), 0 1px 3px rgba(0, 0, 0, 0.35)",
  ],
};

/** Tokeny nezávislé na režimu (definované v obou blocích se stejnou hodnotou). */
const STATIC_TOKENS: Record<string, string> = {
  "--mj-radius-sm": "2px",
  "--mj-radius-md": "4px",
  "--mj-radius-lg": "8px",
  // Papír pod tištěným protokolem (protokol/ProtocolPaper.tsx, R43): bílý i v tmavém režimu.
  "--mj-paper": "#FFFFFF",
};

const FONT_TOKENS = ["--mj-font-heading", "--mj-font-body"];

const ALL_TOKENS = [...Object.keys(COLOR_TOKENS), ...Object.keys(STATIC_TOKENS), ...FONT_TOKENS];

type Rule = { selectors: string[]; body: string; index: number };

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Rozdělí seznam selektorů podle čárek mimo závorky (`:is(h1, h2)` zůstane celý). */
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

/** Selektor bez obsahu závorek a hranatých závorek: zůstanou jen kombinátory nejvyšší úrovně. */
function topLevel(selector: string): string {
  let out = selector.replace(/\[[^\]]*\]/g, "[]");
  let prev = "";
  while (prev !== out) {
    prev = out;
    out = out.replace(/\([^()]*\)/g, "");
  }
  return out;
}

/** Jednoduchý parser plochého CSS (soubor tématu nepoužívá vnořené at-rules). */
function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  let index = 0;
  while ((m = re.exec(stripComments(css))) !== null) {
    rules.push({
      selectors: splitSelectors(m[1])
        .map((s) => s.replace(/\s+/g, " ").trim())
        .filter(Boolean),
      body: m[2],
      index: index++,
    });
  }
  return rules;
}

function declarations(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of body.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const prop = part.slice(0, i).trim();
    const value = part.slice(i + 1).replace(/\s+/g, " ").trim();
    if (prop) map.set(prop, value);
  }
  return map;
}

/** Specificita selektoru bez pseudo-elementů: [id, třídy/atributy/pseudotřídy, typy]. */
function specificity(selector: string): [number, number, number] {
  const ids = (selector.match(/#[\w-]+/g) ?? []).length;
  const classes =
    (selector.match(/\.[\w-]+/g) ?? []).length +
    (selector.match(/\[[^\]]+\]/g) ?? []).length +
    (selector.match(/:(?!:)[\w-]+/g) ?? []).length;
  const types = (selector.replace(/\[[^\]]+\]/g, "").match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return [ids, classes, types];
}

function compareSpecificity(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Blok tokenů se pozná podle obsahu (definuje --mj-surface), ne podle pořadí v souboru. */
function findTokenBlock(rules: Rule[], selector: string): Rule {
  const rule = rules.find(
    (r) => r.selectors.length === 1 && r.selectors[0] === selector && declarations(r.body).has("--mj-surface"),
  );
  if (!rule) throw new Error(`Chybí blok tokenů se selektorem ${selector}`);
  return rule;
}

/** Pravidlo jen s vlastními proměnnými (a color-scheme) samo nic nevykreslí. */
function isTokenOnly(rule: Rule): boolean {
  return [...declarations(rule.body).keys()].every((p) => p.startsWith("--") || p === "color-scheme");
}

/** Pravidlo pro samotný obal modulu (ne pro potomky), i s případným `:not(:has(.equipment-protocol-print))`. */
function isWrapperLevel(selector: string): boolean {
  return /^(\.dark )?\[data-module="majetek"\](:not\(:has\(\.equipment-protocol-print\)\))?$/.test(selector);
}

/** Vlastnosti, které kreslí pozadí prvku. */
const BACKGROUND_PROPS = ["background", "background-color", "background-image"];

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

describe("téma modulu Majetek — majetek-theme.css", () => {
  const css = existsSync(CSS_PATH) ? readFileSync(CSS_PATH, "utf8") : "";
  const rules = parseRules(css);

  it("soubor tématu existuje a obsahuje pravidla", () => {
    expect(existsSync(CSS_PATH)).toBe(true);
    expect(rules.length).toBeGreaterThan(0);
  });

  it("každé pravidlo je omezené na modul (žádné globální selektory)", () => {
    const allowed = [LIGHT, DARK, TEREN];
    for (const rule of rules) {
      for (const sel of rule.selectors) {
        expect(
          allowed.some((prefix) => sel.startsWith(prefix)),
          `selektor mimo rozsah modulu: ${sel}`,
        ).toBe(true);
        // sourozenecké kombinátory by mohly zasáhnout prvky vedle obalu, tedy mimo modul
        expect(topLevel(sel), `selektor se sourozeneckým kombinátorem: ${sel}`).not.toMatch(/[~+]/);
      }
    }
  });

  it("neobsahuje at-rules s globálním dopadem ani vzdálené importy", () => {
    const noComments = stripComments(css);
    expect(noComments).not.toContain("@import url(");
    expect(noComments).not.toMatch(/@import\b/);
    expect(noComments).not.toMatch(/@font-face\b/);
    expect(css).not.toContain("fonts.googleapis");
  });

  it("světlý blok definuje všechny tokeny s hodnotami z design systému", () => {
    const light = declarations(findTokenBlock(rules, LIGHT).body);
    for (const token of ALL_TOKENS) {
      expect(light.has(token), `světlý blok: chybí ${token}`).toBe(true);
    }
    for (const [token, [lightValue]] of Object.entries(COLOR_TOKENS)) {
      expect(light.get(token)?.toUpperCase(), token).toBe(lightValue.toUpperCase());
    }
    for (const [token, value] of Object.entries(STATIC_TOKENS)) {
      expect(light.get(token), token).toBe(value);
    }
    expect(light.get("--mj-primary")).toBe("#D00016");
  });

  it("tmavý blok definuje všechny tokeny s tmavými hodnotami z design systému", () => {
    const dark = declarations(findTokenBlock(rules, DARK).body);
    for (const token of ALL_TOKENS) {
      expect(dark.has(token), `tmavý blok: chybí ${token}`).toBe(true);
    }
    for (const [token, [, darkValue]] of Object.entries(COLOR_TOKENS)) {
      expect(dark.get(token)?.toUpperCase(), token).toBe(darkValue.toUpperCase());
    }
    for (const [token, value] of Object.entries(STATIC_TOKENS)) {
      expect(dark.get(token), token).toBe(value);
    }
  });

  it("písma se berou z proměnných next/font/local s náhradními rodinami z design systému", () => {
    for (const block of [LIGHT, DARK]) {
      const decl = declarations(findTokenBlock(rules, block).body);
      expect(decl.get("--mj-font-heading")).toMatch(/^var\(--mj-font-raleway\), var\(--mj-font-raleway-ext\), /);
      expect(decl.get("--mj-font-body")).toMatch(/^var\(--mj-font-lato\), var\(--mj-font-lato-ext\), /);
    }
  });

  it("barva hlavní akce (--mj-action) je mimo terén primární červená ve světlém i tmavém bloku", () => {
    // Tlačítko `primary` ze sady (_components/ui/Button.tsx) bere barvu z --mj-action; v terénu ji
    // terénní blok přepne na --mj-field-action, bez dark: utilit a bez JS.
    for (const block of [LIGHT, DARK]) {
      const decl = declarations(findTokenBlock(rules, block).body);
      expect(decl.get("--mj-action"), block).toBe("var(--mj-primary)");
      expect(decl.get("--mj-action-hover"), block).toBe("var(--mj-primary-hover)");
    }
  });

  describe("terénní varianta (paleta B)", () => {
    const requiredSelectors = [
      `${DARK} ${TEREN}`,
      `${LIGHT} ${TEREN}`,
      TEREN,
      // /q/[code] nese data-module i data-module-variant na stejném prvku
      `${DARK}${TEREN}`,
    ];
    const terenRule = rules.find(
      (r) => requiredSelectors.every((s) => r.selectors.includes(s)) && declarations(r.body).has("--mj-surface"),
    );

    it("má blok se selektory pro vnořenou i samostatnou variantu", () => {
      expect(terenRule, `chybí blok se selektory: ${requiredSelectors.join(", ")}`).toBeDefined();
    });

    it("v tmavém režimu přebije tmavý blok (vyšší specificita a pozdější pořadí)", () => {
      const darkRule = findTokenBlock(rules, DARK);
      const darkSpec = specificity(DARK);
      for (const sel of [`${DARK} ${TEREN}`, `${DARK}${TEREN}`]) {
        expect(compareSpecificity(specificity(sel), darkSpec), sel).toBeGreaterThan(0);
      }
      expect(terenRule!.index).toBeGreaterThan(darkRule.index);
    });

    it("znovu nastavuje všechny barevné tokeny na světlé hodnoty", () => {
      const decl = declarations(terenRule!.body);
      for (const [token, [lightValue]] of Object.entries(COLOR_TOKENS)) {
        expect(decl.get(token)?.toUpperCase(), token).toBe(lightValue.toUpperCase());
      }
    });

    it("přidává modrou akci terénu #0054B3", () => {
      const decl = declarations(terenRule!.body);
      expect(decl.get("--mj-field-action")?.toUpperCase()).toBe("#0054B3");
    });

    it("přepíná barvu hlavní akce (--mj-action) na modrou akci terénu", () => {
      const decl = declarations(terenRule!.body);
      expect(decl.get("--mj-action")).toBe("var(--mj-field-action)");
      expect(decl.get("--mj-action-hover")?.toUpperCase()).toBe("#003F87");
    });

    it("--mj-action se v terénu vyhodnotí na #0054B3, mimo terén na #D00016 (světle i tmavě)", () => {
      /** Dosadí var(--x) z téhož bloku (proměnná je v bloku definovaná, takže se nebere zděděná). */
      const resolve = (decl: Map<string, string>, name: string, depth = 0): string | undefined => {
        const value = decl.get(name);
        const ref = value?.match(/^var\((--[\w-]+)\)$/);
        if (!ref || depth > 5) return value;
        return resolve(decl, ref[1], depth + 1);
      };
      expect(resolve(declarations(terenRule!.body), "--mj-action")?.toUpperCase()).toBe("#0054B3");
      for (const block of [LIGHT, DARK]) {
        const decl = declarations(findTokenBlock(rules, block).body);
        expect(resolve(decl, "--mj-action")?.toUpperCase(), block).toBe("#D00016");
      }
    });

    it("sama nastavuje barvu textu a pozadí (dědičná barva z tmavého obalu by zůstala tmavá)", () => {
      const decl = declarations(terenRule!.body);
      expect(decl.get("color-scheme")).toBe("light");
      const base = rules.find(
        (r) =>
          r.selectors.some((sel) => sel.startsWith(TEREN) && NOT_IN_PRINT.test(sel)) &&
          declarations(r.body).get("color") === "var(--mj-ink)" &&
          declarations(r.body).get("background-color") === "var(--mj-surface)",
      );
      expect(base, "terén: chybí color/background-color z tokenů").toBeDefined();
    });
  });

  describe("pozadí obalu modulu (R25): obal bez vlastní plochy, terén se světlou plochou", () => {
    it("obal [data-module=\"majetek\"] nekreslí pozadí ve světlém ani tmavém režimu (modul převezme pozadí IGIS)", () => {
      const wrapperRules = rules.filter((r) => r.selectors.some(isWrapperLevel));
      expect(wrapperRules.length).toBeGreaterThan(0);
      for (const rule of wrapperRules) {
        for (const prop of BACKGROUND_PROPS) {
          expect(declarations(rule.body).has(prop), `${rule.selectors.join(", ")} { ${prop} }`).toBe(false);
        }
      }
    });

    it("pravidlo data-module-surface=\"none\" (Task 6) je odstraněné, obal bez pozadí ho nepotřebuje", () => {
      expect(stripComments(css)).not.toContain("data-module-surface");
    });

    it("terénní prvek si kreslí vlastní světlou plochu --mj-surface, tištěný list vynechává", () => {
      const terrain = rules.filter(
        (r) =>
          r.selectors.some((sel) => sel.startsWith(TEREN)) &&
          declarations(r.body).get("background-color") === "var(--mj-surface)",
      );
      expect(terrain.length, "terén: chybí background-color: var(--mj-surface)").toBeGreaterThan(0);
      for (const rule of terrain) {
        for (const sel of rule.selectors) expect(NOT_IN_PRINT.test(sel), `terén nevynechává ${PRINT}: ${sel}`).toBe(true);
      }
      // [data-module-variant="teren"] platí i pro /q/[code], kde obal nese data-module i variantu na stejném prvku
      expect(terrain.some((r) => r.selectors.some((sel) => sel.startsWith(`${TEREN}:not(`)))).toBe(true);
    });

    it("plochy prvků (karty, tabulky, dialogy) mají dál tokeny --mj-surface-raised / --mj-surface-sunken", () => {
      for (const block of [LIGHT, DARK]) {
        const decl = declarations(findTokenBlock(rules, block).body);
        expect(decl.has("--mj-surface-raised"), block).toBe(true);
        expect(decl.has("--mj-surface-sunken"), block).toBe(true);
      }
    });
  });

  it("obsahuje základní pravidla: obal, písmo těla, nadpisy h1–h3 a ne-červený fokus", () => {
    const wrapper = rules.find(
      (r) => r.selectors.includes(LIGHT) && declarations(r.body).get("font-family") === "var(--mj-font-body)",
    );
    expect(wrapper, "obal: chybí font-family var(--mj-font-body)").toBeDefined();
    expect(declarations(wrapper!.body).get("color")).toBe("var(--mj-ink)");

    const headings = rules.find((r) =>
      r.selectors.some((sel) => sel.startsWith(`${LIGHT} :is(h1, h2, h3)`)),
    );
    expect(headings, "nadpisy h1–h3: chybí pravidlo").toBeDefined();
    const headingDecl = declarations(headings!.body);
    expect(headingDecl.get("font-family")).toBe("var(--mj-font-heading)");
    expect(headingDecl.get("font-variant-numeric")).toContain("lining-nums");

    const focus = rules.find((r) => r.selectors.some((sel) => sel.startsWith(`${LIGHT} :focus-visible`)));
    expect(focus, "fokus: chybí pravidlo :focus-visible").toBeDefined();
    const focusDecl = declarations(focus!.body);
    expect(focusDecl.get("outline")).toBe("2px solid var(--mj-focus)");
    expect(focusDecl.get("outline-offset")).toBe("2px");
  });
});

describe("tištěný protokol — téma do listu .equipment-protocol-print nezasahuje", () => {
  const rules = parseRules(existsSync(CSS_PATH) ? readFileSync(CSS_PATH, "utf8") : "");
  const visualRules = rules.filter((r) => !isTokenOnly(r));

  it("téma obsahuje pravidla, která něco vykreslují (kontrola není prázdná)", () => {
    expect(visualRules.length).toBeGreaterThan(0);
  });

  it("kontrola :not(.equipment-protocol-print *) platí jen pro cílový prvek selektoru (na jeho konci)", () => {
    // vyloučení musí stát na prvku, který pravidlo stylizuje, ne na některém předkovi
    expect(NOT_IN_PRINT.test('[data-module="majetek"] :is(h1, h2, h3):not(.equipment-protocol-print *)')).toBe(true);
    expect(
      NOT_IN_PRINT.test(
        '[data-module="majetek"] :focus-visible:not(.equipment-protocol-print, .equipment-protocol-print *)',
      ),
    ).toBe(true);
    expect(NOT_IN_PRINT.test('[data-module="majetek"] input:not(.equipment-protocol-print *)::placeholder')).toBe(true);
    // :not() na předkovi: h1 uvnitř listu by pravidlo zasáhlo
    expect(NOT_IN_PRINT.test('[data-module="majetek"] :not(.equipment-protocol-print *) h1')).toBe(false);
    expect(NOT_IN_PRINT.test('[data-module="majetek"] div:not(.equipment-protocol-print *) > p')).toBe(false);
  });

  it("každé pravidlo pro potomky nebo terénní prvky vynechává tištěný list", () => {
    for (const rule of visualRules) {
      for (const sel of rule.selectors) {
        if (isWrapperLevel(sel)) continue;
        expect(NOT_IN_PRINT.test(sel), `selektor nevynechává ${PRINT}: ${sel}`).toBe(true);
      }
    }
  });

  it("obal nastavuje jen dědičné color a font-family (pozadí ani jiné vlastnosti, ani mimo stránku s listem)", () => {
    for (const rule of visualRules) {
      for (const sel of rule.selectors.filter(isWrapperLevel)) {
        for (const prop of declarations(rule.body).keys()) {
          if (prop.startsWith("--") || prop === "color-scheme") continue;
          expect(["color", "font-family"], `${sel} { ${prop} } by se propsalo do listu`).toContain(prop);
        }
      }
    }
  });

  it("list si color a font-family nastavuje sám, takže dědičné hodnoty z obalu do něj nepropadnou", () => {
    const printRules = parseRules(readFileSync(PRINT_CSS_PATH, "utf8"));
    const sheet = printRules.find((r) => r.selectors.length === 1 && r.selectors[0] === PRINT);
    expect(sheet, `${PRINT} { … } v protocol-print.css`).toBeDefined();
    const decl = declarations(sheet!.body);
    expect(decl.get("font-family")).toContain("DejaVu Sans");
    expect(decl.has("color")).toBe(true);
  });
});

describe("písma modulu — fonts.ts a soubory woff2", () => {
  const FONT_FILES = [
    "Raleway-700-latin.woff2",
    "Raleway-700-latin-ext.woff2",
    "Raleway-800-latin.woff2",
    "Raleway-800-latin-ext.woff2",
    "Lato-400-latin.woff2",
    "Lato-400-latin-ext.woff2",
    "Lato-700-latin.woff2",
    "Lato-700-latin-ext.woff2",
    "Lato-900-latin.woff2",
    "Lato-900-latin-ext.woff2",
  ];

  it("všechny soubory woff2 jsou v repozitáři a jsou to skutečné woff2", () => {
    for (const file of FONT_FILES) {
      const full = path.join(THEME_DIR, "fonts", file);
      expect(existsSync(full), file).toBe(true);
      expect(readFileSync(full).subarray(0, 4).toString("latin1"), file).toBe("wOF2");
    }
  });

  it("u písem je licence OFL", () => {
    const licence = readFileSync(path.join(THEME_DIR, "fonts", "OFL.txt"), "utf8");
    expect(licence).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(licence).toContain("Raleway");
    expect(licence).toContain("Lato");
  });

  it("fonts.ts načítá všechny soubory přes next/font/local a exportuje majetekFontClass", () => {
    const src = existsSync(FONTS_TS_PATH) ? readFileSync(FONTS_TS_PATH, "utf8") : "";
    expect(src).toContain('from "next/font/local"');
    for (const file of FONT_FILES) expect(src, file).toContain(`./fonts/${file}`);
    for (const v of ["--mj-font-raleway", "--mj-font-raleway-ext", "--mj-font-lato", "--mj-font-lato-ext"]) {
      expect(src).toContain(`variable: "${v}"`);
    }
    // každá podmnožina má svůj unicode-range (latin + latin-ext pro obě rodiny)
    expect(src.match(/prop: "unicode-range"/g)?.length).toBe(4);
    expect(src).toMatch(/export const majetekFontClass\s*(:\s*string)?\s*=/);
  });

  it("téma ani písma modulu nestahují nic z Google Fonts", () => {
    const self = path.join(THEME_DIR, "theme.test.ts");
    const textFiles = listFiles(THEME_DIR).filter((f) => f !== self && !f.endsWith(".woff2"));
    expect(textFiles.length).toBeGreaterThan(0);
    for (const file of textFiles) {
      const text = readFileSync(file, "utf8");
      expect(text, path.relative(THEME_DIR, file)).not.toContain("next/font/google");
      expect(text, path.relative(THEME_DIR, file)).not.toContain("fonts.googleapis");
    }
  });
});

describe("layout modulu — obal tématu", () => {
  const src = readFileSync(LAYOUT_PATH, "utf8");

  it("importuje CSS tématu a třídu písem", () => {
    expect(src).toMatch(/import\s+["']\.\/_theme\/majetek-theme\.css["']/);
    expect(src).toMatch(/import\s*\{\s*majetekFontClass\s*\}\s*from\s*["']\.\/_theme\/fonts["']/);
  });

  it("obal data-module=\"majetek\" obsahuje navigaci modulu i obsah stránky", () => {
    const m = src.match(/<div data-module="majetek" className=\{majetekFontClass\}>([\s\S]*?)<\/div>/);
    expect(m, "chybí <div data-module=\"majetek\" className={majetekFontClass}>").not.toBeNull();
    expect(m![1]).toContain("<EquipmentModuleNav");
    expect(m![1]).toContain("{children}");
  });

  it("logika oprávnění zůstává beze změny", () => {
    expect(src).toContain("canAdministerEquipment(userId)");
    expect(src).toContain("canManageRegister(userId)");
    expect(src).toContain("canAdmin={canAdmin} canManageRegister={canManage}");
  });

  it("odkaz Požadavky jen s canSeeEquipmentRequests z lib/equipment/access (R18), bez přímého hasModuleAccess/isAdmin", () => {
    expect(src).toMatch(/import\s*\{[^}]*\bcanSeeEquipmentRequests\b[^}]*\}\s*from\s*["']@\/lib\/equipment\/access["']/);
    expect(src).toContain("canSeeEquipmentRequests(userId)");
    expect(src).toContain("canSeeRequests={canSeeRequests}");
    expect(src).not.toMatch(/\b(hasModuleAccess|isAdmin)\b/);
  });
});

describe("veřejná stránka požadavku — obal tématu (bez vlastního pozadí jako celý modul)", () => {
  const PUBLIC_PAGE = path.join(THEME_DIR, "..", "..", "..", "public", "equipment-request", "page.tsx");
  const src = readFileSync(PUBLIC_PAGE, "utf8");

  it("importuje CSS tématu a obalí obsah do data-module=\"majetek\" (atribut data-module-surface už nepotřebuje)", () => {
    expect(src).toMatch(/import\s+["']@\/app\/\(dashboard\)\/equipment\/_theme\/majetek-theme\.css["']/);
    expect(src).toContain('<div data-module="majetek" className={majetekFontClass}>');
    expect(src).not.toContain("data-module-surface");
  });
});

/**
 * Task 12 — terénní obrazovky v paletě B (Sken, Přesun, /q/[code]).
 *
 * Terén je vždy světlý a hlavní akce je modrá. Hlídá se:
 * - že stránky nesou variantu `data-module-variant="teren"` (a /q, mimo layout modulu, i obal a písma),
 * - že tlačítko `primary` ze sady se v terénu vyhodnotí na `--mj-field-action` (#0054B3), ne na `--mj-primary`,
 * - že terénní soubory nepoužívají třídy tokenů IGIS (`text-foreground`, `bg-card`, `border-border`…):
 *   ty následují tmavý režim IGIS a v tmavém režimu by terén ztmavily.
 */
describe("terénní obrazovky (Task 12) — paleta B", () => {
  const MODULE_DIR = path.join(THEME_DIR, "..");
  const read = (rel: string) => readFileSync(path.join(MODULE_DIR, rel), "utf8");
  const TERRAIN_PAGES = ["scan/page.tsx", "presun/page.tsx", "../q/[code]/page.tsx"];
  /** Terénní stránky a komponenty, které se kreslí jen nebo hlavně v terénu. */
  const TERRAIN_FILES = [
    ...TERRAIN_PAGES,
    "_components/QrCameraReader.tsx",
    "_components/MovementNotifyCheckbox.tsx",
    "_components/TerrainScreen.tsx",
  ];
  const rules = parseRules(readFileSync(CSS_PATH, "utf8"));
  const terenRule = rules.find(
    (r) => r.selectors.includes(TEREN) && declarations(r.body).has("--mj-surface"),
  );

  it.each(TERRAIN_PAGES)("%s nese variantu data-module-variant=\"teren\"", (rel) => {
    expect(read(rel)).toContain('data-module-variant="teren"');
  });

  it("/q/[code] (mimo layout modulu) si přidá obal modulu, variantu terénu, CSS tématu a třídu písem", () => {
    const src = read("../q/[code]/page.tsx");
    expect(src).toMatch(/import\s+["']@\/app\/\(dashboard\)\/equipment\/_theme\/majetek-theme\.css["']/);
    expect(src).toMatch(/import\s*\{\s*majetekFontClass\s*\}\s*from\s*["']@\/app\/\(dashboard\)\/equipment\/_theme\/fonts["']/);
    // obal i varianta na stejném prvku (CSS má pro to selektor [data-module][data-module-variant])
    const wrapper = src.match(/<div\s+data-module="majetek"\s+data-module-variant="teren"[^>]*>/);
    expect(wrapper, 'chybí <div data-module="majetek" data-module-variant="teren" …>').not.toBeNull();
    expect(wrapper![0]).toContain("majetekFontClass");
  });

  it("CSS terénu nastavuje --mj-field-action #0054B3", () => {
    expect(terenRule).toBeDefined();
    expect(declarations(terenRule!.body).get("--mj-field-action")?.toUpperCase()).toBe("#0054B3");
  });

  it("tlačítko primary se v terénu vyhodnotí na --mj-field-action (#0054B3), ne na --mj-primary", async () => {
    const { buttonClasses } = await import("../_components/ui/Button");
    const classes = buttonClasses({ variant: "primary", size: "lg" }).split(/\s+/);
    const bg = classes.find((c) => c.startsWith("bg-["));
    expect(bg, "primary: chybí třída pozadí").toBeDefined();
    // první proměnná v pozadí tlačítka (náhrada za čárkou platí jen mimo obal modulu)
    const used = bg!.match(/^bg-\[var\((--[\w-]+)/)?.[1];
    expect(used).toBe("--mj-action");
    const decl = declarations(terenRule!.body);
    expect(decl.get(used!)).toBe("var(--mj-field-action)");
    expect(decl.get("--mj-field-action")?.toUpperCase()).toBe("#0054B3");
    expect(decl.get("--mj-field-action")?.toUpperCase()).not.toBe(decl.get("--mj-primary")?.toUpperCase());
  });

  it.each(TERRAIN_FILES)("%s nepoužívá třídy tokenů IGIS (tmavý režim by terén ztmavil)", (rel) => {
    const code = read(rel)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const IGIS_TOKEN_CLASS =
      /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|ring|divide|outline|fill|stroke|placeholder|accent)-(?:foreground|background|card|card-foreground|muted|muted-foreground|border|input|primary|primary-foreground|secondary|secondary-foreground|accent|accent-foreground|destructive|destructive-foreground|popover|popover-foreground)(?:\/\d{1,3})?(?![\w-])|var\(--(?:success|warning|foreground|background|primary|muted|card|border|destructive)\)|\(--(?:success|warning)\)/g;
    expect(code.match(IGIS_TOKEN_CLASS) ?? []).toEqual([]);
  });
});

/**
 * Task 14 — inventura a inventarizace.
 *
 * Na stránce inventury skupiny (`inventura/[id]`) jsou terénní jen panely práce v místnostech
 * (`InventoryFieldClient`, `RoomsPanel`). Kancelářská část (rozdíly, inventura dokladem, revize, odevzdání)
 * má běžné téma, takže nesmí variantu terénu nést sama (`DifferencesPanel`, `DocumentPanel`). Soubory inventury
 * nepoužívají třídy tokenů IGIS (`text-muted-foreground`, `bg-card`, `text-(--success)`…): terén by ztmavily
 * a kancelářská část by nepřevzala barvy modulu.
 */
describe("inventura a inventarizace (Task 14) — terénní panely a kancelářská část", () => {
  const MODULE_DIR = path.join(THEME_DIR, "..");
  const read = (rel: string) => readFileSync(path.join(MODULE_DIR, rel), "utf8");
  const TERRAIN_PANELS = ["inventura/[id]/InventoryFieldClient.tsx", "inventura/[id]/RoomsPanel.tsx"];
  const OFFICE_PANELS = ["inventura/[id]/DifferencesPanel.tsx", "inventura/[id]/DocumentPanel.tsx"];
  const TASK14_FILES = [
    "inventura/page.tsx",
    "inventura/InventuraClient.tsx",
    "inventura/[id]/page.tsx",
    "inventura/[id]/InventoryFieldClient.tsx",
    "inventura/[id]/RoomsPanel.tsx",
    "inventura/[id]/FieldUi.tsx",
    "inventura/[id]/FieldDialogs.tsx",
    "inventura/[id]/DifferencesPanel.tsx",
    "inventura/[id]/DocumentPanel.tsx",
    "inventarizace/page.tsx",
    "inventarizace/CampaignListClient.tsx",
    "inventarizace/CampaignCreateForm.tsx",
    "inventarizace/[id]/page.tsx",
    "inventarizace/[id]/CampaignClient.tsx",
    "inventarizace/[id]/CampaignGroupRow.tsx",
    "inventarizace/[id]/CampaignDialogs.tsx",
  ];

  it.each(TERRAIN_PANELS)("%s nese variantu data-module-variant=\"teren\"", (rel) => {
    expect(read(rel)).toContain('data-module-variant="teren"');
  });

  it.each(OFFICE_PANELS)("%s variantu terénu nenese (kancelářská část má běžné téma)", (rel) => {
    expect(read(rel)).not.toContain("data-module-variant");
  });

  it.each(TASK14_FILES)("%s nepoužívá třídy tokenů IGIS", (rel) => {
    const code = read(rel)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const IGIS_TOKEN_CLASS =
      /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|ring|divide|outline|fill|stroke|placeholder|accent)-(?:foreground|background|card|card-foreground|muted|muted-foreground|border|input|primary|primary-foreground|secondary|secondary-foreground|accent|accent-foreground|destructive|destructive-foreground|popover|popover-foreground)(?:\/\d{1,3})?(?![\w-])|var\(--(?:success|warning|foreground|background|primary|muted|card|border|destructive)\)|\(--(?:success|warning|primary|destructive)\)/g;
    expect(code.match(IGIS_TOKEN_CLASS) ?? []).toEqual([]);
  });
});
