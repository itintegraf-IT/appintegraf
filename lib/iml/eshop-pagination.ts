/** Server-side stránkování pro public IML e-shop API. */

export const ESHOP_API_PAGE_SIZES = new Set([25, 50, 75, 100]);
export const ESHOP_API_ALL_MAX = 5000;

export function parseEshopApiPerPage(
  raw: string | null
): { mode: "all" } | { mode: "page"; size: number } {
  if (raw === "all" || raw === "0") return { mode: "all" };
  const n = parseInt(String(raw ?? "25"), 10);
  if (ESHOP_API_PAGE_SIZES.has(n)) return { mode: "page", size: n };
  return { mode: "page", size: 25 };
}

export function eshopPageWindow(
  total: number,
  per: { mode: "all" } | { mode: "page"; size: number },
  pageRaw: number
): {
  take: number;
  skip: number;
  page: number;
  pageCount: number;
  perPage: "all" | number;
} {
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  if (per.mode === "all") {
    return {
      take: ESHOP_API_ALL_MAX,
      skip: 0,
      page: 1,
      pageCount: 1,
      perPage: "all",
    };
  }
  const pageCount = Math.max(1, Math.ceil(total / per.size));
  const safePage = Math.min(page, pageCount);
  return {
    take: per.size,
    skip: (safePage - 1) * per.size,
    page: safePage,
    pageCount,
    perPage: per.size,
  };
}
