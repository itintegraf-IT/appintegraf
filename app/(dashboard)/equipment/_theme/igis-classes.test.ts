import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { findForbiddenClasses, forbiddenClassesInFiles, listSourceFiles, stripComments } from "./igis-classes";

/**
 * Strážní test celého modulu: žádné třídy, které `app/globals.css` přemapuje na barvy IGIS
 * (`bg-white`, `bg-gray-*`, `text-gray-*`, `border-gray-*`, `red-*`…), žádné `dark:`, `focus:ring` ani hex.
 *
 * Kontroluje se KAŽDÝ zdrojový soubor (`.ts` / `.tsx`, bez testů) ve složkách modulu `SCANNED_DIRS`,
 * takže nový soubor stráži neunikne. Výjimky jsou jen ve výslovném seznamu `ALLOWLIST` s důvodem.
 */

const MODULE_DIR = path.resolve(__dirname, "..");

/** Složky modulu: Majetek, terénní /q a veřejná stránka požadavku (mimo modul, ale ve vzhledu Majetku). */
const SCANNED_DIRS = [
  MODULE_DIR,
  path.resolve(MODULE_DIR, "../q"),
  path.resolve(MODULE_DIR, "../../public/equipment-request"),
];

/** Výjimky (cesty od `app/(dashboard)/equipment`) a proč smí obsahovat zakázané třídy či hex. */
const ALLOWLIST: Record<string, string> = {
  // Starší tisková lišta zůstává beze změny pro Personalistiku (běží mimo obal Majetku, v barvách IGIS).
  "protokol/ProtocolPrintBar.tsx": "sdílená tisková lišta mimo obal Majetku (Personalistika)",
  // Tištěný list (beze změny, otisk hlídá protokol/protokol.test.tsx) má v inline stylu podpisových linek `#000`.
  "protokol/presun-mistnosti/page.tsx": "tištěný list s `#000` v inline stylu",
  // Barvy kreslení plátna půdorysu: data pro SVG a `<input type="color">`, ne třídy vzhledu; hex tam být musí.
  "plan/canvas-colors.ts": "barvy plátna půdorysu (data pro SVG a input type=color)",
  // Sama stráž: regulární výrazy hledaných vzorů (`dark:[`, `focus:ring`) obsahují zakázaný text.
  "_theme/igis-classes.ts": "strážní pomocník (vzory hledaných tříd)",
};

const scannedFiles = () =>
  SCANNED_DIRS.flatMap((dir) => listSourceFiles(dir, (d) => readdirSync(d, { withFileTypes: true }), path.join));

describe("findForbiddenClasses", () => {
  it("najde barvy palety Tailwindu i s variantami a průhledností", () => {
    expect(findForbiddenClasses('className="bg-white text-gray-700 hover:bg-gray-50"')).toEqual([
      "bg-white",
      "text-gray-700",
      "hover:bg-gray-50",
    ]);
    expect(findForbiddenClasses('"border-red-200 bg-red-50/50 ring-2 ring-blue-200"')).toEqual([
      "border-red-200",
      "bg-red-50/50",
      "ring-blue-200",
    ]);
    expect(findForbiddenClasses('"text-amber-600 bg-green-600 divide-gray-100 border-t-gray-100"')).toEqual([
      "text-amber-600",
      "bg-green-600",
      "divide-gray-100",
      "border-t-gray-100",
    ]);
  });

  it("najde dark:, focus:ring a hex barvy", () => {
    expect(findForbiddenClasses('"dark:bg-zinc-900 focus:ring-2 bg-[#FFFFFF] text-[#fff]"')).toEqual(
      expect.arrayContaining(["dark:bg-zinc-900", "focus:ring-2", "#FFFFFF", "#fff"]),
    );
  });

  it("propustí proměnné --mj-*, neutrální utility a komentáře", () => {
    expect(
      findForbiddenClasses(
        '"bg-[var(--mj-surface-raised)] border-[color:var(--mj-line)] text-[var(--mj-ink-muted)] whitespace-nowrap text-right"',
      ),
    ).toEqual([]);
    expect(findForbiddenClasses('/** dřív `bg-white text-gray-600` */\n// hover:bg-gray-50\nconst x = 1;')).toEqual([]);
    expect(findForbiddenClasses("<span>#{r.id}</span>")).toEqual([]);
  });

  it("stripComments ponechá kód kolem komentářů", () => {
    expect(stripComments('a /* b */ c\n  // d\ne')).toBe("a  c\n\ne");
  });
});

describe("modul bez barev IGIS (všechny soubory kromě výjimek)", () => {
  it("kontroluje se celý modul včetně sady, navigace a layoutu", () => {
    const rel = scannedFiles().map((file) => path.relative(MODULE_DIR, file));
    expect(rel).toEqual(
      expect.arrayContaining([
        "layout.tsx",
        "_components/EquipmentModuleNav.tsx",
        "_components/EquipmentDialog.tsx",
        "_components/ui/Field.tsx",
        "_components/ui/Select.tsx",
        "../q/[code]/page.tsx",
        "../../public/equipment-request/PublicEquipmentRequestForm.tsx",
      ]),
    );
    expect(rel.filter((file) => /\.(test|spec)\.tsx?$/.test(file))).toEqual([]);
  });

  it("výjimky existují (zastaralá výjimka se musí smazat)", () => {
    const rel = new Set(scannedFiles().map((file) => path.relative(MODULE_DIR, file)));
    expect(Object.keys(ALLOWLIST).filter((file) => !rel.has(file))).toEqual([]);
  });

  it("žádná zakázaná třída ani barva", () => {
    const files = scannedFiles().filter((file) => !(path.relative(MODULE_DIR, file) in ALLOWLIST));
    const offenders = forbiddenClassesInFiles(files, (file) => readFileSync(file, "utf8"));
    expect(offenders.map((o) => `${path.relative(MODULE_DIR, o.file)}: ${o.found.join(", ")}`)).toEqual([]);
  });
});

describe("textové odkazy na hover nemění barvu na --mj-primary-hover", () => {
  // Tmavší červená #AD0010 má na tmavém povrchu kontrast ~2,2 : 1. Odkaz v textu na hover zůstává
  // --mj-primary-text a zvýrazní se podtržením (tlačítka s plným pozadím používají hover pozadí, ne text).
  it("žádný soubor modulu nepoužívá hover:text-[var(--mj-primary-hover)]", () => {
    const files = scannedFiles();
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.filter((file) => readFileSync(file, "utf8").includes("hover:text-[var(--mj-primary-hover)]"));
    expect(offenders.map((file) => path.relative(MODULE_DIR, file))).toEqual([]);
  });
});
