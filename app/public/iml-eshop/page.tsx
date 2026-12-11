"use client";

import { useEffect, useMemo, useState } from "react";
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

export default function ImlEshopCatalogPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qtyById, setQtyById] = useState<Record<number, number>>({});
  const [toast, setToast] = useState<string | null>(null);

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
    () => `${products.length} produkt${products.length === 1 ? "" : products.length < 5 ? "y" : "ů"}`,
    [products.length]
  );

  function addProduct(p: Product) {
    if (!me) return;
    const qty = Math.max(1, qtyById[p.id] || 1);
    addToCart(me.id, {
      product_id: p.id,
      quantity: qty,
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
        <input
          type="search"
          placeholder="Hledat kód, název, SKU…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#E40101] focus:ring-1 focus:ring-[#E40101] sm:max-w-xs"
        />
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
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <article
              key={p.id}
              className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
            >
              <div className="flex h-40 items-center justify-center bg-gray-50">
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.image_url}
                    alt={p.ig_code || "produkt"}
                    className="h-full w-full object-contain p-2"
                  />
                ) : (
                  <span className="text-xs text-gray-400">Bez náhledu</span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#E40101]">
                  {p.ig_code || "—"}
                </div>
                <h2 className="text-sm font-bold text-[#303d48]">
                  {p.client_name || p.ig_short_name || "Produkt"}
                </h2>
                <p className="text-xs text-gray-500">
                  {[p.client_code, p.sku, p.product_format].filter(Boolean).join(" · ") ||
                    " "}
                </p>
                <div className="mt-auto flex items-center gap-2 pt-2">
                  <input
                    type="number"
                    min={1}
                    value={qtyById[p.id] ?? 1}
                    onChange={(e) =>
                      setQtyById((prev) => ({
                        ...prev,
                        [p.id]: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    className="w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => addProduct(p)}
                    className="flex-1 rounded-md bg-[#E40101] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#c40101]"
                  >
                    Do košíku
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
