"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, Store } from "lucide-react";

export type EshopCustomerRow = {
  id: number;
  name: string;
  unit_type: string | null;
  city: string | null;
  portal_users_count: number;
  last_login_at: string | null;
};

export function ImlEshopOverviewClient({
  customers,
}: {
  customers: EshopCustomerRow[];
}) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openPreview(customerId: number) {
    setBusyId(customerId);
    setError(null);
    try {
      const res = await fetch("/api/iml/eshop/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Náhled se nepodařilo otevřít");
        return;
      }
      window.open("/public/iml-eshop", "_blank", "noopener,noreferrer");
    } finally {
      setBusyId(null);
    }
  }

  if (customers.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
        Žádný zákazník zatím nemá účet e-shopu. Účty založíte v detailu zákazníka
        (záložka E-shop přístup).
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Zákazník</th>
              <th className="px-4 py-3 font-semibold">Účty</th>
              <th className="px-4 py-3 font-semibold">Poslední přihlášení</th>
              <th className="px-4 py-3 font-semibold text-right">Akce</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id} className="border-b border-gray-100 last:border-0">
                <td className="px-4 py-3">
                  <Link
                    href={`/iml/customers/${c.id}?tab=eshop`}
                    className="font-semibold text-[#E40101] hover:underline"
                  >
                    {c.name}
                  </Link>
                  <div className="mt-0.5 text-xs text-gray-500">
                    {[c.unit_type, c.city].filter(Boolean).join(" · ") || "—"}
                  </div>
                </td>
                <td className="px-4 py-3 tabular-nums">{c.portal_users_count}</td>
                <td className="px-4 py-3 text-gray-600">
                  {c.last_login_at
                    ? new Date(c.last_login_at).toLocaleString("cs-CZ")
                    : "—"}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void openPreview(c.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-50"
                  >
                    <Store className="h-3.5 w-3.5" />
                    {busyId === c.id ? "Otevírám…" : "Otevřít e-shop"}
                    <ExternalLink className="h-3 w-3 opacity-60" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
