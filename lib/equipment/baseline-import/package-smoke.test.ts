import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { parseBaselineSheet } from "@/lib/equipment/baseline-import/parse";
import { BASELINE_ACTIONS } from "@/lib/equipment/baseline-import/types";

/**
 * Kontrola skutečného balíčku převzetí stavu proti parseru. Balíček leží mimo repozitář
 * (repo je veřejné); cestu předá proměnná prostředí `BASELINE_PACKAGE`, bez ní se test přeskočí:
 *   BASELINE_PACKAGE=/cesta/k/balicku.xlsx npx vitest run lib/equipment/baseline-import/package-smoke.test.ts
 */
const packagePath = process.env.BASELINE_PACKAGE;

describe.skipIf(!packagePath)("balíček převzetí stavu (BASELINE_PACKAGE)", () => {
  it("projde parserem bez chyb", () => {
    const result = parseBaselineSheet(readFileSync(packagePath!));
    if (result.errors.length) console.error("Chyby balíčku:", result.errors.slice(0, 50));
    expect(result.errors).toEqual([]);
    expect(result.rows.length).toBeGreaterThan(0);

    const counts = Object.fromEntries(BASELINE_ACTIONS.map((a) => [a, result.rows.filter((r) => r.action === a).length]));
    console.log("Řádky po akcích:", counts);
    for (const action of BASELINE_ACTIONS) expect(counts[action]).toBeGreaterThanOrEqual(0);
  });
});
