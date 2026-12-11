"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMoneyCz } from "../_lib/cart";

type OrderRow = {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  total: number | null;
  shipping_label: string | null;
  shipping_city: string | null;
  items_count: number;
  items_qty: number;
};

export default function ImlEshopOrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/public/iml-eshop/orders");
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      if (!res.ok) {
        setError(data.error || "Nepodařilo se načíst objednávky");
      } else {
        setOrders(data.orders || []);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-extrabold text-[#303d48]">Moje objednávky</h1>
      <p className="mt-1 text-sm text-gray-500">Historie objednávek vaší jednotky</p>

      {loading ? <p className="mt-6 text-sm text-gray-500">Načítám…</p> : null}
      {error ? (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {!loading && orders.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          Zatím žádné objednávky.
        </p>
      ) : (
        <div className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">Číslo</th>
                <th className="px-4 py-3">Datum</th>
                <th className="px-4 py-3">Stav</th>
                <th className="px-4 py-3">Adresa</th>
                <th className="px-4 py-3">Položky</th>
                <th className="px-4 py-3 text-right">Celkem</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-semibold">
                    <Link
                      href={`/public/iml-eshop/orders/${o.id}`}
                      className="text-[#E40101] hover:underline"
                    >
                      {o.order_number}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {new Date(o.order_date).toLocaleDateString("cs-CZ")}
                  </td>
                  <td className="px-4 py-3">{o.status}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {[o.shipping_label, o.shipping_city].filter(Boolean).join(" · ") ||
                      "—"}
                  </td>
                  <td className="px-4 py-3">
                    {o.items_count} / {o.items_qty} ks
                  </td>
                  <td className="px-4 py-3 text-right font-medium">
                    {formatMoneyCz(o.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
