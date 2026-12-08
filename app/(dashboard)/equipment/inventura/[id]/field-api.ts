/**
 * Volání API inventury skupiny z terénní obrazovky: `fieldFetch` (limit 12 s) + `readApiResponse`
 * (vypršené přihlášení není úspěch). Chyba vždy nese text pro uživatele.
 */

import { readApiResponse } from "@/lib/equipment/api-response";
import { fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";

export type InventoryActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      field?: string;
      /** HTTP stav (0 = server neodpověděl / spojení selhalo). */
      status: number;
      sessionExpired: boolean;
      /** Překážky odevzdání (`submit` → 400). */
      blockers?: string[];
    };

export async function postInventoryAction<T>(
  inventoryId: number,
  endpoint: "field" | "review",
  body: Record<string, unknown>,
  fallbackError = "Akci se nepodařilo uložit."
): Promise<InventoryActionResult<T>> {
  let res: Response;
  try {
    res = await fieldFetch(`/api/equipment/inventories/${inventoryId}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return { ok: false, error: fieldFetchErrorMessage(e), status: 0, sessionExpired: false };
  }
  const raw: unknown = res.ok ? null : await res.clone().json().catch(() => null);
  const result = await readApiResponse<T>(res, fallbackError);
  if (result.ok) return result;
  const blockers = (raw as { blockers?: unknown } | null)?.blockers;
  return {
    ...result,
    status: res.status,
    ...(Array.isArray(blockers) ? { blockers: blockers.filter((b): b is string => typeof b === "string") } : {}),
  };
}

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}
