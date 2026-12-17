/** Stav „aktivní“ = produkt je vidět v e-shop katalogu. */
export function isImlCatalogActiveStatus(
  status: string | null | undefined
): boolean {
  return (status?.trim() ?? "") === "aktivní";
}

/**
 * Při přechodu na aktivní nastavit catalog_listed_at = now.
 * Opětovné uložení už aktivního produktu kurzor nemění.
 */
export function catalogListedAtOnBecomeActive(
  previousStatus: string | null | undefined,
  nextStatus: string | null | undefined
): { catalog_listed_at: Date } | Record<string, never> {
  if (
    isImlCatalogActiveStatus(nextStatus) &&
    !isImlCatalogActiveStatus(previousStatus)
  ) {
    return { catalog_listed_at: new Date() };
  }
  return {};
}

/** Při vytvoření už jako aktivní. */
export function catalogListedAtOnCreate(
  status: string | null | undefined
): Date | null {
  return isImlCatalogActiveStatus(status) ? new Date() : null;
}
