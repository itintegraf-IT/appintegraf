import { isImlOrderReleased, normalizeImlOrderStatus } from "@/lib/iml-constants";
import { hasImlOrderUnlock } from "@/lib/iml-permissions";

/** Alias pro serverovou kontrolu — UI používá `isImlOrderReleased` z constants. */
export function isImlOrderLocked(status: string | null | undefined): boolean {
  return isImlOrderReleased(status);
}

export type ImlOrderLockCheck =
  | { ok: true }
  | { ok: false; status: 403; error: string };

/**
 * Zamčená objednávka: povolen jen status-only PUT a jen s oprávněním unlock.
 * Jakákoli změna obsahu → 403.
 */
export async function checkImlOrderLockedPut(params: {
  userId: number;
  existingStatus: string | null | undefined;
  newStatus: string;
  contentChanging: boolean;
}): Promise<ImlOrderLockCheck> {
  if (!isImlOrderLocked(params.existingStatus)) {
    return { ok: true };
  }

  if (params.contentChanging) {
    return {
      ok: false,
      status: 403,
      error:
        "Objednávka je zamčená (uvolněno do výroby). Nejdřív změňte stav uživatelem s oprávněním odemčení.",
    };
  }

  const prev = normalizeImlOrderStatus(params.existingStatus);
  if (prev === params.newStatus) {
    return { ok: true };
  }

  if (!(await hasImlOrderUnlock(params.userId))) {
    return {
      ok: false,
      status: 403,
      error:
        "Objednávka je zamčená. Změnu stavu mohou provést jen uživatelé s oprávněním odemčení.",
    };
  }

  return { ok: true };
}

export async function checkImlOrderLockedDelete(params: {
  existingStatus: string | null | undefined;
}): Promise<ImlOrderLockCheck> {
  if (!isImlOrderLocked(params.existingStatus)) {
    return { ok: true };
  }
  return {
    ok: false,
    status: 403,
    error:
      "Objednávka je zamčená (uvolněno do výroby). Před smazáním změňte stav uživatelem s oprávněním odemčení.",
  };
}
