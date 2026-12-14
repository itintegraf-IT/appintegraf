export type EshopPerPage = 25 | 50 | 75 | 100 | "all";

export const ESHOP_PER_PAGE_OPTIONS: EshopPerPage[] = [25, 50, 75, 100, "all"];
export const ESHOP_PAGE_SIZES = new Set<number>([25, 50, 75, 100]);
/** Bezpečný strop pro „vše“. */
export const ESHOP_ALL_MAX = 5000;

export function parseEshopPerPage(v: string | null | undefined): EshopPerPage | null {
  if (v === "all" || v === "0") return "all";
  if (v === "25") return 25;
  if (v === "50") return 50;
  if (v === "75") return 75;
  if (v === "100") return 100;
  return null;
}

export function resolveEshopPerPage(
  raw: string | null | undefined,
  fallback: EshopPerPage = 25
): { mode: "all" } | { mode: "page"; size: number } {
  const parsed = parseEshopPerPage(raw);
  if (parsed === "all") return { mode: "all" };
  if (typeof parsed === "number") return { mode: "page", size: parsed };
  if (fallback === "all") return { mode: "all" };
  return { mode: "page", size: fallback };
}
