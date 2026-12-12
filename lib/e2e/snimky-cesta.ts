import fs from "node:fs";
import path from "node:path";

/**
 * Kontrola cest pro snímkovací běh e2e (`e2e/majetek-ui.spec.ts`, blok „Snímky“): snímky ukazují data z kopie
 * DB a repozitář je veřejný, proto složka snímků nesmí ležet v repozitáři a mazání starých snímků se nesmí
 * dostat jinam (např. přes symlink místo podsložky vlny). Čisté pomocné funkce nad souborovým systémem
 * bez Playwrightu, aby šly otestovat ve Vitestu (`snimky-cesta.test.ts`). Aplikace je nepoužívá.
 *
 * Cesty se porovnávají po `fs.realpathSync.native` a bez ohledu na velikost písmen: APFS na macu velikost
 * nerozlišuje, takže `…/desktop/ig/appintegraf/…` je táž složka. Na systému, který ji rozlišuje, je kontrola
 * jen přísnější.
 */

/** Skutečná cesta pro porovnání: nejbližší existující předek přes realpath, zbytek se připojí; malými písmeny. */
function realKey(p: string): string {
  let head = path.resolve(p);
  const tail: string[] = [];
  while (!fs.existsSync(head) && path.dirname(head) !== head) {
    tail.unshift(path.basename(head));
    head = path.dirname(head);
  }
  return path.join(fs.existsSync(head) ? fs.realpathSync.native(head) : head, ...tail).toLowerCase();
}

/** Leží `file` v `root` (nebo je to přímo `root`)? Symlinky se rozbalí. */
export function lieInside(file: string, root: string): boolean {
  const f = realKey(file);
  const r = realKey(root);
  return f === r || f.startsWith(r + path.sep);
}

/**
 * Složka snímků: vrátí absolutní cestu, nebo vyhodí chybu, když je prázdná (jen mezery) nebo leží v některém
 * zakázaném kořeni. Prázdná cesta by se jinak tiše vzala jako aktuální složka (`path.resolve("")` = cwd).
 */
export function overitSnimkyDir(dir: string, zakazane: readonly string[]): string {
  if (dir.trim() === "") {
    throw new Error("MAJETEK_SNIMKY_DIR je prázdná; zadejte cestu ke složce snímků mimo repozitář.");
  }
  const resolved = path.resolve(dir);
  for (const root of zakazane) {
    if (lieInside(resolved, root)) throw new Error(`MAJETEK_SNIMKY_DIR nesmí ležet v repozitáři (${root}).`);
  }
  return resolved;
}

/**
 * Založí podsložku vlny `<dir>/<vlna>` a ověří ji, než se v ní cokoli smaže:
 * - nesmí to být symlink (jinak by mazání šlo do cílové složky, třeba do repozitáře);
 * - její skutečná cesta musí být přesně `<skutečná dir>/<vlna>`;
 * - nesmí ležet v zakázaném kořeni.
 * Při jakékoli neshodě vyhodí chybu.
 */
export function pripravitSlozkuVlny(dir: string, vlna: number, zakazane: readonly string[]): string {
  const base = overitSnimkyDir(dir, zakazane);
  const outDir = path.join(base, String(vlna));
  fs.mkdirSync(outDir, { recursive: true });
  if (fs.lstatSync(outDir).isSymbolicLink()) {
    throw new Error(`Podsložka vlny ${outDir} je symlink; snímky ani mazání do ní nejdou.`);
  }
  const ocekavana = path.join(fs.realpathSync.native(base), String(vlna)).toLowerCase();
  if (fs.realpathSync.native(outDir).toLowerCase() !== ocekavana) {
    throw new Error(`Podsložka vlny ${outDir} vede jinam než do ${ocekavana}.`);
  }
  for (const root of zakazane) {
    if (lieInside(outDir, root)) throw new Error(`Podsložka vlny ${outDir} leží v repozitáři (${root}).`);
  }
  return outDir;
}

/**
 * Smaže staré snímky: jen běžné soubory `*.png` přímo ve složce (ne podsložky, ne jiné soubory, ne symlinky).
 * Interní: volá ji jen `vycistitSlozkuVlny` se složkou z `pripravitSlozkuVlny`. Vrátí počet smazaných.
 */
function smazatStarePng(outDir: string): number {
  let smazano = 0;
  for (const entry of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".png")) {
      fs.unlinkSync(path.join(outDir, entry.name));
      smazano++;
    }
  }
  return smazano;
}

/** Kontrola cesty, založení a ověření podsložky vlny a smazání starých PNG (v tomto pořadí). */
export function vycistitSlozkuVlny(
  dir: string,
  vlna: number,
  zakazane: readonly string[],
): { outDir: string; smazano: number } {
  const outDir = pripravitSlozkuVlny(dir, vlna, zakazane);
  return { outDir, smazano: smazatStarePng(outDir) };
}
