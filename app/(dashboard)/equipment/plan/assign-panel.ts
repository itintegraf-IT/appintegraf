import type { ButtonVariant } from "../_components/ui/Button";

/**
 * Varianty tlačítek panelu přiřazení obkreslené oblasti (jediná primární akce v každém stavu).
 *
 * - `replacing` = je vybraná místnost a panel nabízí „Uložit jako nový tvar …“ (tok „Překreslit tvar“):
 *   skutečným cílem je nahradit tvar, takže primární je toto tlačítko a „Vytvořit místnost“ /
 *   „Přiřadit k polygonu“ jsou sekundární (nepostrkovat k duplicitní místnosti).
 * - Bez vybrané místnosti je primární odeslání aktivní záložky (Vytvořit místnost / Přiřadit k polygonu;
 *   záložky se vylučují, vidět je vždy jen jedno z nich).
 */
export function assignPanelVariants(replacing: boolean): {
  replace: ButtonVariant;
  create: ButtonVariant;
  link: ButtonVariant;
} {
  return replacing
    ? { replace: "primary", create: "secondary", link: "secondary" }
    : { replace: "secondary", create: "primary", link: "primary" };
}
