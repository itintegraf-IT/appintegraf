/**
 * Strážní kontrola tříd, které by do tématu Majetku přimíchaly barvy IGIS.
 *
 * `app/globals.css` (blok „Map Tailwind classes to theme variables“) přemapuje s `!important` třídy jako
 * `.bg-white`, `.bg-gray-*`, `.text-gray-*`, `.border-gray-*`, `.bg-red-50`, `.text-red-600` na proměnné
 * IGIS (`--card`, `--muted`, `--primary`…). Na přestavěných stránkách modulu proto nesmí zůstat žádná
 * barva z palety Tailwindu (ani `white` / `black`), žádné `dark:`, `focus:ring` ani hex barva:
 * všechno jde přes proměnné `--mj-*` nebo sadu `_components/ui`.
 *
 * Kontroluje se kód bez komentářů (dokumentace tyto třídy zmiňuje). Strážní test (`igis-classes.test.ts`)
 * prochází všechny zdrojové soubory modulu (`listSourceFiles`) a výjimky drží ve výslovném seznamu.
 */

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const PROPS =
  "bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|divide|outline|fill|stroke|from|via|to|placeholder|accent|caret|decoration|shadow";

const PALETTE_CLASS = new RegExp(
  `(?<![\\w-])(?:[\\w-]+:)*(?:${PROPS})-(?:(?:${PALETTE})-\\d{2,3}|white|black)(?:\\/\\d{1,3})?(?![\\w-])`,
  "g",
);
const DARK_VARIANT = /(?<![\w-])dark:[\w[\]-]+/g;
const FOCUS_RING = /(?<![\w-])focus:ring[\w-]*/g;
const HEX = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g;

/** Kód bez blokových (`/* … *\/`, i JSX `{/* … *\/}`) a celořádkových (`// …`) komentářů. */
export function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** Zakázané třídy a barvy v kódu (bez duplicit, v pořadí výskytu). */
export function findForbiddenClasses(source: string): string[] {
  const code = stripComments(source);
  const found = [PALETTE_CLASS, DARK_VARIANT, FOCUS_RING, HEX].flatMap((re) => code.match(re) ?? []);
  return [...new Set(found)];
}

/**
 * Zakázané třídy v daných souborech (pomocník strážního testu modulu).
 * `read` dostává cestu souboru (v testu `readFileSync(…, "utf8")`); vrací jen soubory s nálezem.
 */
export function forbiddenClassesInFiles(
  files: readonly string[],
  read: (file: string) => string,
): { file: string; found: string[] }[] {
  return files
    .map((file) => ({ file, found: findForbiddenClasses(read(file)) }))
    .filter((entry) => entry.found.length > 0);
}

/** Zdrojový soubor modulu ke kontrole: `.ts` / `.tsx`, ne test (`*.test.*`, `*.spec.*`) ani typová deklarace. */
export function isCheckedSourceFile(name: string): boolean {
  return /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith(".d.ts");
}

/**
 * Všechny kontrolované zdrojové soubory pod `dir` (rekurzivně, seřazené). `listDir` vrací položky složky
 * (v testu `readdirSync(…, { withFileTypes: true })`), aby pomocník nezávisel přímo na `fs`.
 */
export function listSourceFiles(
  dir: string,
  listDir: (dir: string) => { name: string; isDirectory(): boolean }[],
  join: (...parts: string[]) => string,
): string[] {
  return listDir(dir)
    .flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "node_modules" ? [] : listSourceFiles(full, listDir, join);
      return isCheckedSourceFile(entry.name) ? [full] : [];
    })
    .sort();
}
