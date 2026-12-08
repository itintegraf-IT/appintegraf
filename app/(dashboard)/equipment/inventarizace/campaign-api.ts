/**
 * Volání API inventarizace z obrazovek správce: `fieldFetch` (limit, po kterém se požadavek zruší)
 * + `readApiResponse` (vypršené přihlášení není úspěch). Chyba vždy nese text pro uživatele
 * a u 409 i surové tělo (výpis skupin bez zodpovědné osoby, `existingId`).
 */

import { readApiResponse } from "@/lib/equipment/api-response";
import { fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";

/** Spuštění inventarizace a schválení inventury zapisují stovky řádků — server má limit 120 s. */
export const LONG_ACTION_TIMEOUT_MS = 125000;

export type CampaignApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      field?: string;
      /** HTTP stav (0 = server neodpověděl / spojení selhalo). */
      status: number;
      /** Tělo chybové odpovědi (JSON), pokud nějaké přišlo. */
      raw: unknown;
    };

export async function postCampaignApi<T>(
  url: string,
  body: Record<string, unknown>,
  fallbackError: string,
  timeoutMs?: number
): Promise<CampaignApiResult<T>> {
  let res: Response;
  try {
    res = await fieldFetch(
      url,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      timeoutMs
    );
  } catch (e) {
    return { ok: false, error: fieldFetchErrorMessage(e), status: 0, raw: null };
  }
  const raw: unknown = res.ok ? null : await res.clone().json().catch(() => null);
  const result = await readApiResponse<T>(res, fallbackError);
  if (result.ok) return result;
  return {
    ok: false,
    error: result.error,
    ...(result.field ? { field: result.field } : {}),
    status: res.status,
    raw,
  };
}
