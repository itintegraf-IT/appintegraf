/** Stavy inventury skupiny (odevzdání, vrácení, schválení) — čisté funkce bez DB. */

export type InventoryAction = "submit" | "return" | "approve";

type InventoryStatus = "in_progress" | "submitted" | "approved";

type TransitionResult =
  | { ok: true; status: InventoryStatus }
  | { ok: false; error: string; httpStatus: 403 | 409 };

const TRANSITIONS: Record<InventoryAction, { from: InventoryStatus; to: InventoryStatus; managerOnly: boolean }> = {
  submit: { from: "in_progress", to: "submitted", managerOnly: false },
  return: { from: "submitted", to: "in_progress", managerOnly: true },
  approve: { from: "submitted", to: "approved", managerOnly: true },
};

/** Hláška, když akce ze současného stavu nikdy projít nemůže (409). */
function stateConflictMessage(status: string, action: InventoryAction): string {
  if (status === "approved") return "Inventura je už schválená a nelze ji měnit.";
  if (status === "submitted" && action === "submit") return "Inventura je už odevzdaná.";
  if (status === "in_progress" && action === "approve") return "Schválit jde jen odevzdanou inventuru.";
  if (status === "in_progress" && action === "return") return "Vrátit jde jen odevzdanou inventuru.";
  return "Inventuru v tomto stavu nelze takto změnit.";
}

/**
 * Přechod stavu inventury skupiny: in_progress → submitted (odevzdá zodpovědný / kdo smí zapisovat),
 * submitted → in_progress (vrátí správa evidence), submitted → approved (schválí správa evidence).
 * Nejdřív se kontroluje stav (409, akce odsud nikdy neprojde), pak oprávnění (403).
 * Neznámý stav (např. starý `completed`) → 409.
 */
export function inventoryTransition(
  status: string,
  action: InventoryAction,
  actor: { isManager: boolean; canWrite: boolean }
): TransitionResult {
  const rule = TRANSITIONS[action];
  if (!rule || rule.from !== status) {
    return { ok: false, error: stateConflictMessage(status, action), httpStatus: 409 };
  }
  const allowed = rule.managerOnly ? actor.isManager : actor.canWrite;
  if (!allowed) return { ok: false, error: "Nemáte oprávnění", httpStatus: 403 };
  return { ok: true, status: rule.to };
}

/** „U 1 chybějící položky“ / „U 2 chybějících položek“ (genitiv po předložce „u“). */
function missingItemsPhrase(n: number): string {
  return n === 1 ? "1 chybějící položky" : `${n} chybějících položek`;
}

/**
 * Co brání odevzdání inventury skupiny. Chybějící řádek musí mít vysvětlení.
 * U inventury dokladem je chybějící řádek bez vysvětlení „neověřený“ — ověří se dokladem,
 * nebo se vysvětlí (např. prodané auto); hlásí se jednou hláškou o ověření.
 */
export function submitBlockers(
  lines: { line_status: string; explanation: string | null; found_method: string | null }[],
  method: "scan" | "document"
): string[] {
  const unexplained = lines.filter((l) => l.line_status === "missing" && !l.explanation?.trim()).length;
  if (unexplained === 0) return [];
  if (method === "document") {
    return [`Neověřeno dokladem: ${unexplained} — ověřte dokladem, nebo doplňte vysvětlení.`];
  }
  return [`U ${missingItemsPhrase(unexplained)} chybí vysvětlení`];
}
