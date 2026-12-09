/**
 * Původ záznamu (`origin_note` — značka importu a text z účetní evidence) vidí jen správa evidence
 * (`canManageRegister`). Routy, které vrací celé řádky `equipment_items`, ho ostatním odeberou tady.
 */

/** Kopie položky bez `origin_note`. */
export function withoutOriginNote<T extends object>(item: T): Omit<T, "origin_note"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { origin_note, ...visible } = item as T & { origin_note?: unknown };
  return visible;
}

/** Položky pro čtenáře: správa evidence je dostane beze změny, ostatní bez `origin_note`. */
export function redactItemsForReader<T extends object>(
  items: T[],
  canManageRegister: boolean
): T[] | Omit<T, "origin_note">[] {
  return canManageRegister ? items : items.map(withoutOriginNote);
}
