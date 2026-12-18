"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { formatMoneyCz } from "../../_lib/cart";
import { fillCartFromOrder } from "../../_lib/reorder";

type OrderDetail = {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  expected_ship_date: string | null;
  notes: string | null;
  total: number | null;
  shipping_address_id: number | null;
  can_cancel: boolean;
  shipping_snapshot_label: string | null;
  shipping_snapshot_recipient: string | null;
  shipping_snapshot_street: string | null;
  shipping_snapshot_city: string | null;
  shipping_snapshot_postal_code: string | null;
  shipping_snapshot_country: string | null;
  items: Array<{
    id: number;
    quantity: number;
    unit_price: number | null;
    subtotal: number | null;
    product: {
      id: number;
      ig_code: string | null;
      ig_short_name: string | null;
      client_code: string | null;
      client_name: string | null;
      product_format: string | null;
    } | null;
  }>;
};

type Me = {
  id: number;
  staff_preview?: boolean;
  staff_user_id?: number;
  customer_id?: number;
};

export default function ImlEshopOrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id ?? "");
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [orderRes, meRes] = await Promise.all([
        fetch(`/api/public/iml-eshop/orders/${encodeURIComponent(id)}`),
        fetch("/api/public/iml-eshop/me"),
      ]);
      const data = await orderRes.json().catch(() => ({}));
      if (cancelled) return;
      if (!orderRes.ok) {
        setError(data.error || "Objednávka nenalezena");
        return;
      }
      setOrder(data.order);
      if (meRes.ok) {
        const meData = await meRes.json().catch(() => ({}));
        if (!cancelled && meData.user) setMe(meData.user);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function cancelOrder() {
    if (me?.staff_preview || !order?.can_cancel || busy) return;
    const ok = window.confirm(
      `Opravdu stornovat objednávku ${order.order_number}?`
    );
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/public/iml-eshop/orders/${encodeURIComponent(id)}/cancel`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Storno se nepodařilo");
        return;
      }
      setOrder((prev) =>
        prev
          ? { ...prev, status: data.status || "zrušená", can_cancel: false }
          : prev
      );
    } finally {
      setBusy(false);
    }
  }

  function reorder() {
    if (!order || !me || busy) return;
    setActionError(null);
    const result = fillCartFromOrder(me, order);
    if (!result.ok) {
      if (result.error) setActionError(result.error);
      return;
    }
    router.push("/public/iml-eshop/cart");
  }

  if (error) {
    return (
      <div>
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        <Link href="/public/iml-eshop/orders" className="mt-4 inline-block text-sm text-[#E40101]">
          ← Zpět na seznam
        </Link>
      </div>
    );
  }

  if (!order) {
    return <p className="text-sm text-gray-500">Načítám…</p>;
  }

  const address = [
    order.shipping_snapshot_label,
    order.shipping_snapshot_recipient,
    order.shipping_snapshot_street,
    [order.shipping_snapshot_postal_code, order.shipping_snapshot_city]
      .filter(Boolean)
      .join(" "),
    order.shipping_snapshot_country,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/public/iml-eshop/orders" className="text-sm font-semibold text-[#E40101]">
        ← Objednávky
      </Link>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#303d48]">{order.order_number}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {new Date(order.order_date).toLocaleDateString("cs-CZ")} · {order.status}
            {order.total != null ? ` · ${formatMoneyCz(order.total)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={reorder}
            disabled={!me || busy}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-40"
          >
            Objednat znovu
          </button>
          {order.can_cancel && !me?.staff_preview ? (
            <button
              type="button"
              onClick={cancelOrder}
              disabled={busy}
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
            >
              Stornovat
            </button>
          ) : null}
        </div>
      </div>

      {actionError ? (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Doručení
          </h2>
          <pre className="mt-2 whitespace-pre-wrap font-[inherit] text-sm text-[#303d48]">
            {address || "—"}
          </pre>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Poznámka
          </h2>
          <p className="mt-2 text-sm text-[#303d48]">{order.notes || "—"}</p>
        </div>
      </div>

      <div className="mt-6 overflow-x-auto overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">Produkt</th>
              <th className="w-24 px-4 py-3">Množství</th>
              <th className="w-28 px-4 py-3 text-right">Cena/ks</th>
              <th className="w-28 px-4 py-3 text-right">Celkem</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((it) => (
              <tr key={it.id} className="border-t border-gray-100">
                <td className="px-4 py-3">
                  <div className="font-semibold text-[#303d48]">
                    {it.product?.ig_code || "—"}
                  </div>
                  <div className="text-xs text-gray-500">
                    {it.product?.client_name || it.product?.ig_short_name}
                    {it.product?.product_format
                      ? ` · ${it.product.product_format}`
                      : ""}
                  </div>
                </td>
                <td className="px-4 py-3">{it.quantity} ks</td>
                <td className="px-4 py-3 text-right">{formatMoneyCz(it.unit_price)}</td>
                <td className="px-4 py-3 text-right font-medium">
                  {formatMoneyCz(it.subtotal)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200 bg-gray-50">
              <td colSpan={3} className="px-4 py-3 text-right text-sm font-semibold text-gray-700">
                Součet
              </td>
              <td className="px-4 py-3 text-right text-base font-extrabold text-[#303d48]">
                {formatMoneyCz(order.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
