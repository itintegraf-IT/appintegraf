import { isCostCenterCode } from "./cost-centers";

/**
 * Účetní údaje položky, které mění jen správa evidence (`canManageRegister`):
 * datum zařazení, středisko (kód z číselníku ABRA Gen) a účet. Čistá funkce
 * bez DB — sdílí ji úprava položky (PUT) i testy. Prázdná hodnota = null.
 */

export type ItemAccountingField = "in_service_date" | "cost_center" | "gl_account";

export type ItemAccountingValue = {
  in_service_date: Date | null;
  cost_center: string | null;
  gl_account: string | null;
};

export type ItemAccountingResult =
  | { ok: true; value: ItemAccountingValue }
  | { ok: false; field: ItemAccountingField; error: string };

/** Text bez okolních mezer; null/undefined/prázdný → null; jiný typ než text → undefined (chyba). */
function optionalText(v: unknown): string | null | undefined {
  if (v == null) return null;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t === "" ? null : t;
}

/** "YYYY-MM-DD" → Date (UTC půlnoc); neexistující den (30. 2.) → null. */
function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

export function validateItemAccounting(input: {
  in_service_date?: unknown;
  cost_center?: unknown;
  gl_account?: unknown;
}): ItemAccountingResult {
  const dateText = optionalText(input.in_service_date);
  let in_service_date: Date | null = null;
  if (dateText === undefined) {
    return { ok: false, field: "in_service_date", error: "Neplatné datum zařazení" };
  }
  if (dateText !== null) {
    in_service_date = parseDateOnly(dateText);
    if (!in_service_date) return { ok: false, field: "in_service_date", error: "Neplatné datum zařazení" };
  }

  const cost_center = optionalText(input.cost_center);
  if (cost_center === undefined || (cost_center !== null && !isCostCenterCode(cost_center))) {
    return { ok: false, field: "cost_center", error: "Neznámé středisko" };
  }

  const gl_account = optionalText(input.gl_account);
  if (gl_account === undefined || (gl_account !== null && !/^\d{3,6}$/.test(gl_account))) {
    return { ok: false, field: "gl_account", error: "Účet musí být číslo (3–6 číslic)" };
  }

  return { ok: true, value: { in_service_date, cost_center, gl_account } };
}
