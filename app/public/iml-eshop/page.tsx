"use client";

import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, List, Rows3, X } from "lucide-react";
import { addToCart } from "./_lib/cart";

type Product = {
  id: number;
  ig_code: string | null;
  ig_short_name: string | null;
  client_code: string | null;
  client_name: string | null;
  sku: string | null;
  product_format: string | null;
  has_image: boolean;
  image_url: string | null;
};

type Me = { id: number };

type CatalogView = "grid" | "list" | "list-thumbs";

const VIEW_STORAGE_KEY = "iml-eshop-catalog-view";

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
  onAdd,
}: {
  flex?: boolean;
  value: number | "";
  onChange: (raw: string) => void;
  onBlur: () => void;
  onAdd: () => void;
}) {
  return (
    <div className={`flex items-center gap-2 ${flex ? "w-full sm:w-auto" : ""}`}>
      <input
        type="number"
        min={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        className="w-32 rounded-md border border-gray-300 px-2 py-1.5 text-sm sm:w-36"
        aria-label="Množství"
      />
      <button
        type="button"
        onClick={onAdd}
        className={`rounded-md bg-[#E40101] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#c40101] ${
          flex ? "flex-1 sm:flex-none" : ""
        }`}
      >
        Do košíku
      </button>
    </div>
  );
}

export default function ImlEshopCatalogPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Prázdný string = mezistav při mazání/přepisování. */
  const [qtyById, setQtyById] = useState<Record<number, number | "">>({});
  const [toast, setToast] = useState<string | null>(null);
  const [view, setView] = useState<CatalogView>("grid");
  const [preview, setPreview] = useState<Product | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(VIEW_STORAGE_KEY);
      if (isCatalogView(stored)) setView(stored);
    } catch {
      /* ignore */
    }
  }, []);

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
      const url = q
        ? `/api/public/iml-eshop/products?q=${encodeURIComponent(q)}`
        : "/api/public/iml-eshop/products";
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      if (!res.ok) {
        setError(data.error || "Nepodařilo se načíst katalog");
        setProducts([]);
      } else {
        setProducts(data.products || []);
      }
      setLoading(false);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  const countLabel = useMemo(
    () =>
      `${products.length} produkt${products.length === 1 ? "" : products.length < 5 ? "y" : "ů"}`,
    [products.length]
  );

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

  function addProduct(p: Product) {
    if (!me) return;
    const qty = resolveQty(p.id);
    setQtyById((prev) => ({ ...prev, [p.id]: qty }));
    addToCart(me.id, {
      product_id: p.id,
      quantity: qty,
      unit_price: null,
      ig_code: p.ig_code,
      label: p.client_name || p.ig_short_name || p.ig_code,
    });
    setToast(`Přidáno: ${p.ig_code || p.client_name || p.id} (${qty} ks)`);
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
            onChange={(e) => setQ(e.target.value)}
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

      {!loading && products.length > 0 && view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <article
              key={p.id}
              className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
            >
              <div className="flex h-40 items-center justify-center bg-gray-50">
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
                <div className="mt-auto pt-2">
                  <QtyAndAdd
                    flex
                    value={qtyById[p.id] ?? 1}
                    onChange={(raw) => setQtyFromInput(p.id, raw)}
                    onBlur={() => commitQty(p.id)}
                    onAdd={() => addProduct(p)}
                  />
                </div>
              </div>
            </article>
          ))}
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
              {products.map((p) => (
                <tr key={p.id} className="border-t border-gray-100 hover:bg-gray-50/80">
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
                        value={qtyById[p.id] ?? 1}
                        onChange={(raw) => setQtyFromInput(p.id, raw)}
                        onBlur={() => commitQty(p.id)}
                        onAdd={() => addProduct(p)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-[#303d48]"
                aria-label="Zavřít"
              >
                <X className="h-5 w-5" />
              </button>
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
