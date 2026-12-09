/**
 * Číselník středisek podle ABRA Gen (ostře od 1. 10. 2026) a převodník
 * starých kódů z dřívější účetní evidence. Čisté funkce, bez DB.
 */

export type CostCenter = { readonly code: string; readonly name: string };

export const COST_CENTERS: readonly CostCenter[] = [
  { code: "1010", name: "Výroba" },
  { code: "1011", name: "Údržba a správa" },
  { code: "1012", name: "Expedice" },
  { code: "1030", name: "Obchod" },
  { code: "1040", name: "Majitelé" },
  { code: "1050", name: "Administrativa" },
  { code: "1051", name: "IT" },
  { code: "1052", name: "Finance & Právo" },
  { code: "1101", name: "Pre Press + DTP" },
  { code: "1103", name: "Rotační tisk" },
  { code: "1104", name: "Ofsetový tisk" },
];

/** Účet drobného majetku — položka s tímto účtem je drobný majetek. */
export const SMALL_ASSET_GL_ACCOUNT = "501700";

/** Staré kódy středisek → kódy ABRA Gen. 0 a neznámé kódy se nepřevádějí. */
const LEGACY_COST_CENTER_MAP: Readonly<Record<string, string>> = {
  "80": "1040",
  "90": "1050",
  "100": "1012",
  "110": "1030",
  "120": "1011",
  "130": "1010",
  "140": "1010",
};

const NAME_BY_CODE = new Map(COST_CENTERS.map((c) => [c.code, c.name]));

export function isCostCenterCode(code: string): boolean {
  return NAME_BY_CODE.has(code);
}

export function costCenterName(code: string | null): string | null {
  if (code == null) return null;
  return NAME_BY_CODE.get(code) ?? null;
}

/**
 * Převede starý kód střediska na kód ABRA Gen. Platný nový kód vrátí beze změny;
 * 0, prázdná hodnota a neznámý kód → null (řádek jde k rozhodnutí).
 */
export function convertLegacyCostCenter(old: string | number | null): string | null {
  if (old == null) return null;
  const key = String(old).trim();
  if (key === "") return null;
  if (isCostCenterCode(key)) return key;
  return LEGACY_COST_CENTER_MAP[key] ?? null;
}
