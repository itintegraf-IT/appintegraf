"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";

type ShapeOpt = {
  id: number;
  shape_code: string;
  shape_type: string;
  width_mm?: number | string;
  height_mm?: number | string;
};

type HistoryRow = {
  order_id: number;
  order_number: string;
  job_number: string | null;
  order_date: string;
  status: string;
  customer_name: string | null;
  total_qty: number;
  total_price: number;
  unit_price: number | null;
  price_per_1000: number | null;
};

export default function OrderShapePricesPage() {
  const [shapes, setShapes] = useState<ShapeOpt[]>([]);
  const [search, setSearch] = useState("");
  const [shapeId, setShapeId] = useState("");
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [shapeLabel, setShapeLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/iml/shapes")
      .then((r) => r.json())
      .then((d) => setShapes(d.shapes ?? []))
      .catch(() => setShapes([]));
  }, []);

  const filteredShapes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return shapes.slice(0, 80);
    return shapes
      .filter((s) => s.shape_code.toLowerCase().includes(q) || s.shape_type.toLowerCase().includes(q))
      .slice(0, 80);
  }, [shapes, search]);

  const loadHistory = async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/iml/orders/shape-price-history?shape_id=${id}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Načtení historie selhalo");
        setRows([]);
        return;
      }
      setShapeLabel(data.shape?.label ?? data.shape?.shape_code ?? "");
      setRows(data.rows ?? []);
    } catch {
      setError("Načtení historie selhalo");
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Kalkulace cen podle tvaru</h1>
          <p className="mt-1 text-gray-600">
            Přehled zakázek (A), kde se tvar použil — množství a ceny
          </p>
        </div>
        <Link
          href="/iml/orders"
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Objednávky
        </Link>
      </div>

      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <label className="mb-1 block text-sm font-medium text-gray-700">Hledat tvar</label>
        <div className="relative mb-3 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Kód tvaru…"
            className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <select
            value={shapeId}
            onChange={(e) => setShapeId(e.target.value)}
            className="min-w-[260px] rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">— Vyberte tvar —</option>
            {filteredShapes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shape_code} ({s.shape_type}
                {s.width_mm != null && s.height_mm != null
                  ? `, ${s.width_mm}×${s.height_mm}`
                  : ""}
                )
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!shapeId || loading}
            onClick={() => void loadHistory(shapeId)}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {loading ? "Načítám…" : "Zobrazit zakázky"}
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>

      {shapeLabel && (
        <h2 className="mb-3 text-lg font-semibold text-gray-900">Tvar: {shapeLabel}</h2>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50">
            <tr>
              <th className="px-3 py-2 text-left font-semibold text-gray-700">Číslo</th>
              <th className="px-3 py-2 text-left font-semibold text-gray-700">Zakázka</th>
              <th className="px-3 py-2 text-left font-semibold text-gray-700">Zákazník</th>
              <th className="px-3 py-2 text-left font-semibold text-gray-700">Datum</th>
              <th className="px-3 py-2 text-right font-semibold text-gray-700">Množství</th>
              <th className="px-3 py-2 text-right font-semibold text-gray-700">Celková cena</th>
              <th className="px-3 py-2 text-right font-semibold text-gray-700">Cena / ks</th>
              <th className="px-3 py-2 text-right font-semibold text-gray-700">Cena / 1000 ks</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-gray-500">
                  {shapeId
                    ? "Žádné zakázky pro tento tvar (nebo ještě nehledáno)."
                    : "Vyberte tvar a zobrazte historii."}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.order_id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-3 py-2 font-mono">
                    <Link
                      href={`/iml/orders/${r.order_id}`}
                      className="text-red-600 hover:text-red-700"
                    >
                      {r.order_number}
                    </Link>
                  </td>
                  <td className="px-3 py-2 font-mono text-gray-700">
                    {r.job_number?.trim() || "—"}
                  </td>
                  <td className="px-3 py-2">{r.customer_name ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {new Date(r.order_date).toLocaleDateString("cs-CZ")}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.total_qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.total_price.toLocaleString("cs-CZ", { maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.unit_price != null
                      ? r.unit_price.toLocaleString("cs-CZ", { maximumFractionDigits: 4 })
                      : "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.price_per_1000 != null
                      ? r.price_per_1000.toLocaleString("cs-CZ", { maximumFractionDigits: 2 })
                      : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
