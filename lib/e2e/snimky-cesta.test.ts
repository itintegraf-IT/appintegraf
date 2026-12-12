import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { lieInside, overitSnimkyDir, pripravitSlozkuVlny, vycistitSlozkuVlny } from "./snimky-cesta";

let tmp: string;
/** Zakázaný kořen (v reálném běhu repozitář) a mimo něj složka snímků. */
let repo: string;
let snimky: string;

const touch = (file: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "x");
};

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "snimky-cesta-"));
  repo = path.join(tmp, "Repo");
  snimky = path.join(tmp, "snimky");
  fs.mkdirSync(repo);
  touch(path.join(repo, "app", "obrazek.png"));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("lieInside", () => {
  it("pozná cestu uvnitř kořene, i neexistující a jinou velikostí písmen", () => {
    expect(lieInside(path.join(repo, "app"), repo)).toBe(true);
    expect(lieInside(repo, repo)).toBe(true);
    expect(lieInside(path.join(repo, "nove", "snimky"), repo)).toBe(true);
    expect(lieInside(path.join(tmp, "repo", "nove"), repo)).toBe(true);
  });

  it("sourozenec se stejným začátkem názvu a složka mimo kořen nejsou uvnitř", () => {
    expect(lieInside(path.join(tmp, "Repo-snimky"), repo)).toBe(false);
    expect(lieInside(snimky, repo)).toBe(false);
  });

  it("rozbalí symlink na kořen", () => {
    const link = path.join(tmp, "odkaz");
    fs.symlinkSync(repo, link);
    expect(lieInside(path.join(link, "snimky"), repo)).toBe(true);
  });
});

describe("overitSnimkyDir", () => {
  it("odmítne složku v zakázaném kořeni a pustí složku mimo", () => {
    expect(() => overitSnimkyDir(path.join(repo, "snimky"), [repo])).toThrow(/nesmí ležet v repozitáři/);
    expect(overitSnimkyDir(snimky, [repo])).toBe(path.resolve(snimky));
  });
});

describe("pripravitSlozkuVlny a vycistitSlozkuVlny", () => {
  it("založí podsložku vlny a smaže v ní jen PNG soubory přímo ve složce", () => {
    const out = path.join(snimky, "0");
    touch(path.join(out, "stary-svetly-1366.png"));
    touch(path.join(out, "STARY.PNG"));
    touch(path.join(out, "poznamka.txt"));
    touch(path.join(out, "podslozka", "jiny.png"));
    touch(path.join(snimky, "1", "jina-vlna.png"));

    const { outDir, smazano } = vycistitSlozkuVlny(snimky, 0, [repo]);

    expect(outDir).toBe(out);
    expect(smazano).toBe(2);
    expect(fs.readdirSync(out).sort()).toEqual(["podslozka", "poznamka.txt"]);
    expect(fs.existsSync(path.join(out, "podslozka", "jiny.png"))).toBe(true);
    expect(fs.existsSync(path.join(snimky, "1", "jina-vlna.png"))).toBe(true);
  });

  it("symlink místo podsložky vlny odmítne a nic nesmaže (ani v cíli symlinku)", () => {
    fs.mkdirSync(snimky);
    fs.symlinkSync(path.join(repo, "app"), path.join(snimky, "0"));

    expect(() => vycistitSlozkuVlny(snimky, 0, [repo])).toThrow(/symlink/);
    expect(fs.existsSync(path.join(repo, "app", "obrazek.png"))).toBe(true);
  });

  it("symlink podsložky vlny mimo zakázané kořeny také odmítne a nic nesmaže", () => {
    const jinde = path.join(tmp, "jinde");
    touch(path.join(jinde, "cizi.png"));
    fs.mkdirSync(snimky);
    fs.symlinkSync(jinde, path.join(snimky, "2"));

    expect(() => pripravitSlozkuVlny(snimky, 2, [repo])).toThrow(/symlink/);
    expect(fs.existsSync(path.join(jinde, "cizi.png"))).toBe(true);
  });

  it("složka snímků jako symlink do repozitáře se odmítne už při kontrole cesty", () => {
    const link = path.join(tmp, "snimky-odkaz");
    fs.symlinkSync(repo, link);

    expect(() => vycistitSlozkuVlny(link, 0, [repo])).toThrow(/nesmí ležet v repozitáři/);
    expect(fs.existsSync(path.join(repo, "0"))).toBe(false);
    expect(fs.existsSync(path.join(repo, "app", "obrazek.png"))).toBe(true);
  });

  it("prázdná nebo jen mezerová složka snímků se odmítne a nic nezaloží ani nesmaže (ani v aktuální složce)", () => {
    const cwd = process.cwd();
    const pred = fs.readdirSync(cwd).sort();
    for (const dir of ["", "   ", "\t \n"]) {
      expect(() => vycistitSlozkuVlny(dir, 0, [repo])).toThrow(/MAJETEK_SNIMKY_DIR je prázdná/);
      expect(() => pripravitSlozkuVlny(dir, 3, [repo])).toThrow(/MAJETEK_SNIMKY_DIR je prázdná/);
    }
    expect(fs.readdirSync(cwd).sort()).toEqual(pred);
    expect(fs.existsSync(path.join(cwd, "0"))).toBe(pred.includes("0"));
    expect(fs.readdirSync(tmp).sort()).toEqual(["Repo"]);
  });

  it("složka snímků zapsaná jinou velikostí písmen uvnitř kořene se odmítne", () => {
    expect(() => vycistitSlozkuVlny(path.join(tmp, "repo", "snimky"), 0, [repo])).toThrow(/nesmí ležet v repozitáři/);
  });
});
