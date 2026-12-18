"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMoneyCz } from "../_lib/cart";
import {
  type EshopPerPage,
  parseEshopPerPage,
} from "../_lib/pagination";
import { EshopPager } from "../_components/EshopPager";
import { fillCartFromOrder } from "../_lib/reorder";

type OrderRow = {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  total: number | null;
  shipping_label: string | null;
  shipping_city: string | null;
  shipping_address_id: number | null;
  can_cancel: boolean;
  items_count: number;
  items_qty: number;
  items: Array<{
    quantity: number;
    unit_price: number | null;
    product: {
      id: number;
      ig_code: string | null;
      ig_short_name: string | null;
      client_name: string | null;
    } | null;
  }>;
};

type Me = {
  id: number;
  staff_preview?: boolean;
  staff_user_id?: number;
  customer_id?: number;
};

const PER_PAGE_STORAGE_KEY = "iml-eshop-orders-per-page";

export default function ImlEshopOrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [skip, setSkip] = useState(0);
  const [perPage, setPerPage] = useState<EshopPerPage>(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const stored = parseEshopPerPage(localStorage.getItem(PER_PAGE_STORAGE_KEY));
      if (stored != null) setPerPage(stored);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PER_PAGE_STORAGE_KEY, String(perPage));
    } catch {
      /* ignore */
    }
  }, [perPage]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const meRes = await fetch("/api/public/iml-eshop/me");
      if (!cancelled && meRes.ok) {
        const meData = await meRes.json().catch(() => ({}));
        if (meData.user) setMe(meData.user);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      params.set("per_page", String(perPage));
      if (perPage !== "all") params.set("page", String(page));
      const res = await fetch(`/api/public/iml-eshop/orders?${params}`);
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      if (!res.ok) {
        setError(data.error || "Nepodařilo se načíst objednávky");
        setOrders([]);
        setTotal(0);
        setPageCount(1);
        setSkip(0);
      } else {
        setOrders(data.orders || []);
        setTotal(Number(data.total) || 0);
        setPageCount(Math.max(1, Number(data.page_count) || 1));
        setSkip(Number(data.skip) || 0);
        if (typeof data.page === "number" && data.page !== page && perPage !== "all") {
          setPage(data.page);
        }
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [page, perPage]);

  function changePerPage(v: EshopPerPage) {
    setPerPage(v);
    setPage(1);
  }

  async function cancelOrder(o: OrderRow) {
    if (me?.staff_preview || !o.can_cancel || busyId != null) return;
    const ok = window.confirm(`Opravdu stornovat objednávku ${o.order_number}?`);
    if (!ok) return;
    setBusyId(o.id);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/public/iml-eshop/orders/${encodeURIComponent(o.id)}/cancel`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Storno se nepodařilo");
        return;
      }
      setOrders((prev) =>
        prev.map((row) =>
          row.id === o.id
            ? { ...row, status: data.status || "zrušená", can_cancel: false }
            : row
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  function reorder(o: OrderRow) {
    if (!me || busyId != null) return;
    setActionError(null);
    const result = fillCartFromOrder(me, o);
    if (!result.ok) {
      if (result.error) setActionError(result.error);
      return;
    }
    router.push("/public/iml-eshop/cart");
  }

  return (
    <div>
      <h1 className="text-2xl font-extrabold text-[#303d48]">Moje objednávky</h1>
      <p className="mt-1 text-sm text-gray-500">Historie objednávek vaší jednotky</p>

      {loading ? <p className="mt-6 text-sm text-gray-500">Načítám…</p> : null}
      {error ? (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      {actionError ? (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      {!loading && total === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          Zatím žádné objednávky.
        </p>
      ) : null}

      {!loading && total > 0 ? (
        <div className="mt-6 mb-4">
          <EshopPager
            page={page}
            pageCount={pageCount}
            perPage={perPage}
            total={total}
            pageSize={orders.length}
            skip={skip}
            onPage={setPage}
            onPerPage={changePerPage}
          />
        </div>
      ) : null}

      {!loading && orders.length > 0 ? (
        <div className="overflow-x-auto overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">Číslo</th>
                <th className="px-4 py-3">Datum</th>
                <th className="px-4 py-3">Stav</th>
                <th className="px-4 py-3">Adresa</th>
                <th className="px-4 py-3">Položky</th>
                <th className="px-4 py-3 text-right">Celkem</th>
                <th className="px-4 py-3 text-right">Akce</th>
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
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => reorder(o)}
                        disabled={!me || busyId != null}
                        className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-40"
                      >
                        Znovu
                      </button>
                      {o.can_cancel && !me?.staff_preview ? (
                        <button
                          type="button"
                          onClick={() => cancelOrder(o)}
                          disabled={busyId != null}
                          className="rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
                        >
                          Storno
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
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
            pageSize={orders.length}
            skip={skip}
            onPage={setPage}
            onPerPage={changePerPage}
          />
        </div>
      ) : null}
    </div>
  );
}
