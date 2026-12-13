/**
 * Barvy kreslení plátna půdorysu (SVG) a výchozí hodnota `<input type="color">`.
 *
 * Hodnoty jsou přesně ty, které kreslení používalo před redesignem: plátno a jeho logika se v Tasku 11
 * nemění. Jsou to data pro atributy SVG a pro barevný vstup (ten vyžaduje tvar `#rrggbb`), ne třídy
 * vzhledu, proto hex zůstává a soubor není ve strážním testu `_theme/igis-classes.test.ts`.
 */

/** Rozkreslený (neuložený) polygon: čára, výplň a body. */
export const PLAN_DRAFT_COLOR = "#dc2626";

/** Popisek místnosti (kód a počet položek) uprostřed polygonu. */
export const PLAN_LABEL_COLOR = "#111";

/** Výchozí barva ve výběru barvy, když místnost ještě žádnou nemá. */
export const PLAN_COLOR_INPUT_FALLBACK = "#ef4444";
