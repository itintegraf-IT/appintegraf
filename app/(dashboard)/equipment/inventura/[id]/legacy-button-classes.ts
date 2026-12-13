/**
 * Původní třídy tlačítek terénní obrazovky inventury (před redesignem, barvy IGIS).
 *
 * Inventura a inventarizace (Task 14) je už nepoužívají (tlačítka sady `_components/ui/Button`). Zůstávají jen
 * pro stránky Nastavení, které je importují z `FieldUi` (`settings/ceny`, `settings/prevzeti`) a přestaví je
 * vlna 3 redesignu; potom tento soubor zmizí. Hodnoty jsou beze změny, aby se vzhled Nastavení do vlny 3
 * neměnil.
 */
export const secondaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";
export const primaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
