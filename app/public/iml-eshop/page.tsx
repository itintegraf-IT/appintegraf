"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, LayoutGrid, List, Rows3, X } from "lucide-react";
import {
  addToCart,
  formatPriceInput,
  parsePriceInput,
  readCart,
  sanitizePriceDraft,
} from "./_lib/cart";
import {
  type EshopPerPage,
  parseEshopPerPage,
} from "./_lib/pagination";
import { EshopPager } from "./_components/EshopPager";

type Product = {
  id: number;
  ig_code: string | null;
  ig_short_name: string | null;
  client_code: string | null;
  client_name: string | null;
  sku: string | null;
  product_format: string | null;
  has_image: boolean;
  has_preview_download: boolean;
  image_url: string | null;
};

type Me = {
  id: number;
  staff_preview?: boolean;
  staff_user_id?: number;
  customer_id?: number;
};

type CatalogView = "grid" | "list" | "list-thumbs";

const VIEW_STORAGE_KEY = "iml-eshop-catalog-view";
const PER_PAGE_STORAGE_KEY = "iml-eshop-catalog-per-page";

const VIEW_OPTIONS: Array<{
  id: CatalogView;
  label: string;
  shortLabel: string;
  icon: typeof LayoutGrid;
}> = [
  { id: "grid", label: "Dlaždice", shortLabel: "Dlaždice", icon: LayoutGrid },
  { id: "list", label: "Seznam", shortLabel: "Seznam", icon: List },
  {
    id: "list-thumbs",
    label: "Seznam s náhledy",
    shortLabel: "Náhledy",
    icon: Rows3,
  },
];

function isCatalogView(v: string | null): v is CatalogView {
  return v === "grid" || v === "list" || v === "list-thumbs";
}

function productMeta(p: Product): string {
  return [p.sku, p.product_format].filter(Boolean).join(" · ");
}

/** Mimo page — jinak po každém setState remount a ztráta focusu při psaní. */
function QtyAndAdd({
  flex,
  value,
  onChange,
  onBlur,
  onFocus,
  onAdd,
}: {
  flex?: boolean;
  value: number | "";
  onChange: (raw: string) => void;
  onBlur: () => void;
  onFocus: () => void;
  onAdd: (unitPrice: number | null) => void;
}) {
  const [priceDraft, setPriceDraft] = useState("");

  function commitPriceDraft() {
    const n = parsePriceInput(priceDraft);
    setPriceDraft(n != null ? formatPriceInput(n) : "");
    return n;
  }

  function handleAdd() {
    onAdd(commitPriceDraft());
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 ${flex ? "w-full" : ""}`}>
      <input
        type="number"
        min={1}
        value={value === "" ? "" : value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        className="w-24 rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:w-28"
        aria-label="Množství"
        title="Množství"
        placeholder="ks"
      />
      <input
        type="text"
        inputMode="decimal"
        value={priceDraft}
        onChange={(e) => setPriceDraft(sanitizePriceDraft(e.target.value))}
        onBlur={commitPriceDraft}
        className="w-24 rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:w-28"
        aria-label="Cena za kus (volitelné)"
        title="Smluvní cena/ks (Kč), volitelné — např. 0,00 nebo ,00"
        placeholder="0,00"
      />
      <button
        type="button"
        onClick={handleAdd}
        className={`rounded-md bg-[#E40101] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#c40101] ${
          flex ? "flex-1 sm:flex-none" : ""
        }`}
      >
        Do košíku
      </button>
    </div>
  );
}

function ImlEshopCatalogPageInner() {
  const searchParams = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [skip, setSkip] = useState(0);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<EshopPerPage>(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Prázdný string = mezistav při mazání/přepisování; výchozí = prázdné (placeholder ks). */
  const [qtyById, setQtyById] = useState<Record<number, number | "">>({});
  const [cartIds, setCartIds] = useState<Set<number>>(() => new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [view, setView] = useState<CatalogView>("grid");
  const [preview, setPreview] = useState<Product | null>(null);
  const [downloadBusyId, setDownloadBusyId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const storedView = localStorage.getItem(VIEW_STORAGE_KEY);
      if (isCatalogView(storedView)) setView(storedView);
      const storedPer = parseEshopPerPage(
        localStorage.getItem(PER_PAGE_STORAGE_KEY)
      );
      if (storedPer != null) setPerPage(storedPer);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const fromUrl = (searchParams.get("q") || "").trim();
    if (!fromUrl) return;
    setQ(fromUrl);
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [preview]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      /* ignore */
    }
  }, [view]);

  useEffect(() => {
    try {
      localStorage.setItem(PER_PAGE_STORAGE_KEY, String(perPage));
    } catch {
      /* ignore */
    }
  }, [perPage]);

  useEffect(() => {
    if (!me) {
      setCartIds(new Set());
      return;
    }
    const syncCart = () => {
      setCartIds(new Set(readCart(me).map((it) => it.product_id)));
    };
    syncCart();
    window.addEventListener("iml-eshop-cart", syncCart);
    window.addEventListener("storage", syncCart);
    return () => {
      window.removeEventListener("iml-eshop-cart", syncCart);
      window.removeEventListener("storage", syncCart);
    };
  }, [me]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const meRes = await fetch("/api/public/iml-eshop/me");
      if (!meRes.ok) return;
      const meData = await meRes.json();
      if (!cancelled) setMe(meData.user);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      params.set("per_page", String(perPage));
      if (perPage !== "all") params.set("page", String(page));
      const res = await fetch(`/api/public/iml-eshop/products?${params}`);
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      if (!res.ok) {
        setError(data.error || "Nepodařilo se načíst katalog");
        setProducts([]);
        setTotal(0);
        setPageCount(1);
        setSkip(0);
      } else {
        setProducts(data.products || []);
        setTotal(Number(data.total) || 0);
        setPageCount(Math.max(1, Number(data.page_count) || 1));
        setSkip(Number(data.skip) || 0);
        if (typeof data.page === "number" && data.page !== page && perPage !== "all") {
          setPage(data.page);
        }
      }
      setLoading(false);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, page, perPage]);

  const countLabel = useMemo(() => {
    const n = total;
    return `${n} produkt${n === 1 ? "" : n > 0 && n < 5 ? "y" : "ů"}`;
  }, [total]);

  function changePerPage(v: EshopPerPage) {
    setPerPage(v);
    setPage(1);
  }

  function changeSearch(value: string) {
    setQ(value);
    setPage(1);
  }

  async function downloadPreview(p: Product) {
    if (!p.has_preview_download || downloadBusyId != null) return;
    setDownloadBusyId(p.id);
    try {
      const res = await fetch(
        `/api/public/iml-eshop/products/${p.id}/preview-download`
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setToast(data.error || "Náhled se nepodařilo stáhnout");
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const match = /filename="([^"]+)"/i.exec(cd);
      const filename =
        match?.[1] ||
        `${(p.ig_code || `produkt-${p.id}`).replace(/[^\w.\-]+/g, "_")}-nahled.jpg`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setToast("Náhled se nepodařilo stáhnout");
    } finally {
      setDownloadBusyId(null);
    }
  }

  function resolveQty(productId: number): number {
    const v = qtyById[productId];
    if (v === "" || v == null || !Number.isFinite(v) || v < 1) return 1;
    return Math.floor(v);
  }

  function setQtyFromInput(productId: number, raw: string) {
    if (raw === "") {
      setQtyById((prev) => ({ ...prev, [productId]: "" }));
      return;
    }
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n)) return;
    setQtyById((prev) => ({ ...prev, [productId]: Math.max(0, n) }));
  }

  function commitQty(productId: number) {
    setQtyById((prev) => ({ ...prev, [productId]: resolveQty(productId) }));
  }

  /** Klik do pole: vyprázdnit výchozí 1 / prázdné, ať jde rovnou psát. */
  function focusQty(productId: number) {
    setQtyById((prev) => {
      const v = prev[productId];
      if (v === undefined || v === "" || v === 1) {
        return { ...prev, [productId]: "" };
      }
      return prev;
    });
  }

  function addProduct(p: Product, unitPrice: number | null) {
    if (!me) return;
    const qty = resolveQty(p.id);
    const price =
      unitPrice != null && unitPrice > 0
        ? Math.round(unitPrice * 100) / 100
        : null;
    setQtyById((prev) => ({ ...prev, [p.id]: qty }));
    addToCart(me, {
      product_id: p.id,
      quantity: qty,
      unit_price: price,
      ig_code: p.ig_code,
      label: p.client_name || p.ig_short_name || p.ig_code,
    });
    const pricePart =
      price != null ? ` × ${price.toFixed(2)} Kč` : "";
    setToast(
      `Přidáno: ${p.ig_code || p.client_name || p.id} (${qty} ks${pricePart})`
    );
    setTimeout(() => setToast(null), 2000);
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#303d48]">Katalog</h1>
          <p className="mt-1 text-sm text-gray-500">
            Pouze vaše aktivní produkty · {countLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <div
            className="inline-flex flex-nowrap shrink-0 rounded-md border border-gray-200 bg-white p-0.5 shadow-sm"
            role="group"
            aria-label="Zobrazení katalogu"
          >
            {VIEW_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = view === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  aria-label={opt.label}
                  aria-pressed={active}
                  onClick={() => setView(opt.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#E40101]/10 text-[#E40101]"
                      : "text-[#303d48] hover:bg-gray-50"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden lg:inline">{opt.shortLabel}</span>
                </button>
              );
            })}
          </div>
          <input
            type="search"
            placeholder="Hledat kód, název, SKU…"
            value={q}
            onChange={(e) => changeSearch(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#E40101] focus:ring-1 focus:ring-[#E40101] sm:max-w-xs"
          />
        </div>
      </div>

      {toast ? (
        <div className="mb-4 rounded-md bg-[#E40101]/10 px-3 py-2 text-sm font-semibold text-[#E40101]">
          {toast}
        </div>
      ) : null}
      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      {loading ? <p className="text-sm text-gray-500">Načítám…</p> : null}

      {!loading && products.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          Žádné produkty k objednání.
        </p>
      ) : null}

      {!loading && total > 0 ? (
        <div className="mb-4">
          <EshopPager
            page={page}
            pageCount={pageCount}
            perPage={perPage}
            total={total}
            pageSize={products.length}
            skip={skip}
            onPage={setPage}
            onPerPage={changePerPage}
          />
        </div>
      ) : null}

      {!loading && products.length > 0 && view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => {
            const inCart = cartIds.has(p.id);
            return (
            <article
              key={p.id}
              className={`flex flex-col overflow-hidden rounded-xl border shadow-sm ${
                inCart
                  ? "border-[#E40101]/40 bg-[#E40101]/5"
                  : "border-gray-200 bg-white"
              }`}
            >
              <div className="relative flex h-40 items-center justify-center bg-gray-50">
                {inCart ? (
                  <span className="absolute left-2 top-2 z-10 rounded-md bg-[#E40101] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    V košíku
                  </span>
                ) : null}
                {p.image_url ? (
                  <button
                    type="button"
                    onClick={() => setPreview(p)}
                    className="h-full w-full cursor-zoom-in p-0"
                    title="Zvětšit náhled"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.image_url}
                      alt={p.ig_code || "produkt"}
                      className="h-full w-full object-contain p-2"
                    />
                  </button>
                ) : (
                  <span className="text-xs text-gray-400">Bez náhledu</span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#E40101]">
                  {p.ig_code || "—"}
                </div>
                <div className="text-xs text-gray-600">
                  Kód klienta:{" "}
                  <span className="font-mono font-semibold text-[#303d48]">
                    {p.client_code?.trim() || "—"}
                  </span>
                </div>
                <h2 className="text-sm font-bold text-[#303d48]">
                  {p.client_name || p.ig_short_name || "Produkt"}
                </h2>
                <p className="text-xs text-gray-500">{productMeta(p) || " "}</p>
                <div className="mt-auto space-y-2 pt-2">
                  {p.has_preview_download ? (
                    <button
                      type="button"
                      onClick={() => downloadPreview(p)}
                      disabled={downloadBusyId != null}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadBusyId === p.id ? "Generuji…" : "Stáhnout náhled"}
                    </button>
                  ) : null}
                  <QtyAndAdd
                    flex
                    value={qtyById[p.id] ?? ""}
                    onChange={(raw) => setQtyFromInput(p.id, raw)}
                    onFocus={() => focusQty(p.id)}
                    onBlur={() => commitQty(p.id)}
                    onAdd={(unitPrice) => addProduct(p, unitPrice)}
                  />
                </div>
              </div>
            </article>
            );
          })}
        </div>
      ) : null}

      {!loading && products.length > 0 && view !== "grid" ? (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                {view === "list-thumbs" ? (
                  <th className="w-16 px-3 py-3 sm:w-20">Náhled</th>
                ) : null}
                <th className="px-3 py-3">Kód IG</th>
                <th className="px-3 py-3">Kód klienta</th>
                <th className="px-3 py-3">Název</th>
                <th className="hidden px-3 py-3 lg:table-cell">Detail</th>
                <th className="px-3 py-3 text-right">Objednat</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const inCart = cartIds.has(p.id);
                return (
                <tr
                  key={p.id}
                  className={`border-t border-gray-100 ${
                    inCart
                      ? "bg-[#E40101]/5 hover:bg-[#E40101]/10"
                      : "hover:bg-gray-50/80"
                  }`}
                >
                  {view === "list-thumbs" ? (
                    <td className="px-3 py-2">
                      {p.image_url ? (
                        <button
                          type="button"
                          onClick={() => setPreview(p)}
                          className="flex h-12 w-12 cursor-zoom-in items-center justify-center overflow-hidden rounded border border-gray-100 bg-gray-50 p-0 hover:ring-2 hover:ring-[#E40101]/40 sm:h-14 sm:w-14"
                          title="Zvětšit náhled"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.image_url}
                            alt={p.ig_code || "produkt"}
                            className="h-full w-full object-contain p-0.5"
                          />
                        </button>
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded border border-gray-100 bg-gray-50 sm:h-14 sm:w-14">
                          <span className="px-1 text-center text-[9px] leading-tight text-gray-400">
                            Bez náhledu
                          </span>
                        </div>
                      )}
                    </td>
                  ) : null}
                  <td className="px-3 py-2 align-middle font-mono text-xs font-semibold text-[#E40101]">
                    {p.ig_code || "—"}
                    {inCart ? (
                      <span className="mt-1 block w-fit rounded bg-[#E40101] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                        V košíku
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 align-middle font-mono text-xs font-semibold text-[#303d48]">
                    {p.client_code?.trim() || "—"}
                  </td>
                  <td className="px-3 py-2 align-middle">
                    <div className="font-semibold text-[#303d48]">
                      {p.client_name || p.ig_short_name || "Produkt"}
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500 lg:hidden">
                      {productMeta(p) || null}
                    </div>
                  </td>
                  <td className="hidden px-3 py-2 align-middle text-xs text-gray-500 lg:table-cell">
                    {productMeta(p) || "—"}
                  </td>
                  <td className="px-3 py-2 align-middle">
                    <div className="flex justify-end">
                      <QtyAndAdd
                        value={qtyById[p.id] ?? ""}
                        onChange={(raw) => setQtyFromInput(p.id, raw)}
                        onFocus={() => focusQty(p.id)}
                        onBlur={() => commitQty(p.id)}
                        onAdd={(unitPrice) => addProduct(p, unitPrice)}
                      />
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && total > 0 ? (
        <div className="mt-4">
          <EshopPager
            page={page}
            pageCount={pageCount}
            perPage={perPage}
            total={total}
            pageSize={products.length}
            skip={skip}
            onPage={setPage}
            onPerPage={changePerPage}
          />
        </div>
      ) : null}

      {preview?.image_url ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Náhled produktu"
          onClick={() => setPreview(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-[#E40101]">
                  {preview.ig_code || "—"}
                  {preview.client_code?.trim()
                    ? ` · ${preview.client_code.trim()}`
                    : ""}
                </p>
                <p className="truncate text-sm font-bold text-[#303d48]">
                  {preview.client_name || preview.ig_short_name || "Produkt"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {preview.has_preview_download ? (
                  <button
                    type="button"
                    onClick={() => downloadPreview(preview)}
                    disabled={downloadBusyId != null}
                    className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadBusyId === preview.id
                      ? "Generuji…"
                      : "Stáhnout náhled"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-[#303d48]"
                  aria-label="Zavřít"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center bg-gray-50 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.image_url}
                alt={preview.ig_code || "náhled"}
                className="max-h-[75vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function ImlEshopCatalogPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">Načítám…</p>}>
      <ImlEshopCatalogPageInner />
    </Suspense>
  );
}
