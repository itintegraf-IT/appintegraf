"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CartItem, clearCart, readCart, writeCart } from "../_lib/cart";

type Address = {
  id: number;
  label: string | null;
  recipient: string | null;
  street: string | null;
  city: string | null;
  postal_code: string | null;
  country: string | null;
  is_default: boolean;
};

type Me = { id: number };

export default function ImlEshopCartPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<CartItem[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [shippingId, setShippingId] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [meRes, addrRes] = await Promise.all([
        fetch("/api/public/iml-eshop/me"),
        fetch("/api/public/iml-eshop/shipping-addresses"),
      ]);
      if (!meRes.ok) return;
      const meData = await meRes.json();
      if (cancelled) return;
      setMe(meData.user);
      setItems(readCart(meData.user.id));
      if (addrRes.ok) {
        const addrData = await addrRes.json();
        const list: Address[] = addrData.addresses || [];
        setAddresses(list);
        const def = list.find((a) => a.is_default) || list[0];
        if (def) setShippingId(def.id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function updateQty(productId: number, quantity: number) {
    if (!me) return;
    const next = items
      .map((it) =>
        it.product_id === productId
          ? { ...it, quantity: Math.max(0, Math.floor(quantity) || 0) }
          : it
      )
      .filter((it) => it.quantity > 0);
    setItems(next);
    writeCart(me.id, next);
  }

  async function submit() {
    if (!me) return;
    if (items.length === 0) {
      setError("Košík je prázdný");
      return;
    }
    if (!shippingId) {
      setError("Vyberte doručovací adresu");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/public/iml-eshop/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipping_address_id: shippingId,
          notes: notes.trim() || undefined,
          items: items.map((it) => ({
            product_id: it.product_id,
            quantity: it.quantity,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Objednávku se nepodařilo odeslat");
        return;
      }
      clearCart(me.id);
      router.push(`/public/iml-eshop/orders/${data.id}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-extrabold text-[#303d48]">Košík</h1>
      <p className="mt-1 text-sm text-gray-500">Bez cen — cenu doplní Integraf po přijetí.</p>

      {items.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          Košík je prázdný. Přidejte produkty z katalogu.
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Produkt</th>
                  <th className="w-36 px-4 py-3 sm:w-40">Množství</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.product_id} className="border-t border-gray-100">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#303d48]">
                        {it.ig_code || `#${it.product_id}`}
                      </div>
                      <div className="text-xs text-gray-500">{it.label}</div>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) =>
                          updateQty(it.product_id, parseInt(e.target.value, 10) || 0)
                        }
                        className="w-32 rounded-md border border-gray-300 px-2 py-1.5 sm:w-36"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <label className="block text-sm font-semibold text-[#303d48]">
              Doručovací adresa
              <select
                value={shippingId}
                onChange={(e) =>
                  setShippingId(e.target.value ? Number(e.target.value) : "")
                }
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                required
              >
                <option value="">— vyberte —</option>
                {addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {[a.label, a.recipient, a.street, a.city, a.postal_code]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
              </select>
            </label>
            {addresses.length === 0 ? (
              <p className="mt-2 text-xs text-amber-700">
                Nemáte žádnou doručovací adresu. Kontaktujte Integraf.
              </p>
            ) : null}

            <label className="mt-4 block text-sm font-semibold text-[#303d48]">
              Poznámka
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                placeholder="Volitelná poznámka k objednávce"
              />
            </label>
          </div>

          {error ? (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          ) : null}

          <button
            type="button"
            disabled={busy || addresses.length === 0}
            onClick={() => void submit()}
            className="w-full rounded-md bg-[#E40101] px-4 py-3 text-sm font-semibold text-white hover:bg-[#c40101] disabled:opacity-60 sm:w-auto"
          >
            {busy ? "Odesílám…" : "Odeslat objednávku"}
          </button>
        </div>
      )}
    </div>
  );
}
