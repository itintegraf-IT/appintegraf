"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { formatMoneyCz } from "../../_lib/cart";

type InquiryDetail = {
  id: number;
  inquiry_number: string;
  inquiry_date: string;
  status: string;
  notes: string | null;
  total: number | null;
  shipping_label: string | null;
  converted_order_id: number | null;
  converted_order_number: string | null;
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

export default function ImlEshopInquiryDetailPage() {
  const params = useParams();
  const id = String(params.id ?? "");
  const [inquiry, setInquiry] = useState<InquiryDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch(
        `/api/public/iml-eshop/inquiries/${encodeURIComponent(id)}`
      );
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      if (!res.ok) {
        setError(data.error || "Poptávka nenalezena");
        return;
      }
      setInquiry(data.inquiry);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) {
    return (
      <div>
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
        <Link
          href="/public/iml-eshop/inquiries"
          className="mt-4 inline-block text-sm text-[#E40101]"
        >
          ← Zpět na seznam
        </Link>
      </div>
    );
  }

  if (!inquiry) {
    return <p className="text-sm text-gray-500">Načítám…</p>;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/public/iml-eshop/inquiries"
        className="text-sm font-semibold text-[#E40101]"
      >
        ← Poptávky
      </Link>
      <h1 className="mt-3 text-2xl font-extrabold text-[#303d48]">
        {inquiry.inquiry_number}
      </h1>
      <p className="mt-1 text-sm text-gray-500">
        {new Date(inquiry.inquiry_date).toLocaleDateString("cs-CZ")} ·{" "}
        {inquiry.status}
        {inquiry.total != null ? ` · ${formatMoneyCz(inquiry.total)}` : ""}
      </p>
      {inquiry.converted_order_id && inquiry.converted_order_number ? (
        <p className="mt-2 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-800">
          Poptávka byla překlopena do objednávky{" "}
          <strong>{inquiry.converted_order_number}</strong>. Detail objednávky
          najdete v záložce Objednávky (pokud je vám zobrazena).
        </p>
      ) : (
        <p className="mt-2 text-sm text-gray-600">
          Jde o nezávaznou poptávku. Integraf ji zpracuje a případně připraví
          nabídku / objednávku.
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Preferované doručení
          </h2>
          <p className="mt-2 text-sm text-[#303d48]">
            {inquiry.shipping_label || "—"}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Poznámka
          </h2>
          <p className="mt-2 text-sm text-[#303d48]">{inquiry.notes || "—"}</p>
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
            {inquiry.items.map((it) => (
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
                <td className="px-4 py-3 text-right">
                  {formatMoneyCz(it.unit_price)}
                </td>
                <td className="px-4 py-3 text-right font-medium">
                  {formatMoneyCz(it.subtotal)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200 bg-gray-50">
              <td
                colSpan={3}
                className="px-4 py-3 text-right text-sm font-semibold text-gray-700"
              >
                Součet
              </td>
              <td className="px-4 py-3 text-right text-base font-extrabold text-[#303d48]">
                {formatMoneyCz(inquiry.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
