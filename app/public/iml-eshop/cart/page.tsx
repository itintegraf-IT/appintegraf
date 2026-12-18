"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CartItem,
  type CartOwner,
  cartTotal,
  clearCart,
  consumeReorderDraft,
  formatMoneyCz,
  formatPriceInput,
  lineSubtotal,
  parsePriceInput,
  readCart,
  sanitizePriceDraft,
  writeCart,
} from "../_lib/cart";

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

type Me = CartOwner & { staff_preview?: boolean };

export default function ImlEshopCartPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<CartItem[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [shippingId, setShippingId] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Draft ceny při psaní (product_id → text), aby šlo zadat ,14. */
  const [priceDraftById, setPriceDraftById] = useState<Record<number, string>>(
    {}
  );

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
      const cart = readCart(meData.user as CartOwner);
      setItems(cart);
      setPriceDraftById(
        Object.fromEntries(
          cart.map((it) => [it.product_id, formatPriceInput(it.unit_price)])
        )
      );
      if (addrRes.ok) {
        const addrData = await addrRes.json();
        const list: Address[] = addrData.addresses || [];
        setAddresses(list);
        const draft = consumeReorderDraft();
        if (draft?.notes) setNotes(draft.notes);
        const fromReorder =
          draft?.shipping_address_id != null
            ? list.find((a) => a.id === draft.shipping_address_id)
            : null;
        const def = fromReorder || list.find((a) => a.is_default) || list[0];
        if (def) setShippingId(def.id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const total = useMemo(() => cartTotal(items), [items]);

  function persist(next: CartItem[]) {
    setItems(next);
    if (me) writeCart(me, next);
  }

  function updateQty(productId: number, quantity: number) {
    if (!me) return;
    const next = items
      .map((it) =>
        it.product_id === productId
          ? { ...it, quantity: Math.max(0, Math.floor(quantity) || 0) }
          : it
      )
      .filter((it) => it.quantity > 0);
    persist(next);
  }

  function updatePriceDraft(productId: number, raw: string) {
    setPriceDraftById((prev) => ({
      ...prev,
      [productId]: sanitizePriceDraft(raw),
    }));
  }

  function commitPrice(productId: number) {
    if (!me) return;
    const draft = priceDraftById[productId] ?? "";
    const unit_price = parsePriceInput(draft);
    setPriceDraftById((prev) => ({
      ...prev,
      [productId]: unit_price != null ? formatPriceInput(unit_price) : "",
    }));
    const next = items.map((it) =>
      it.product_id === productId ? { ...it, unit_price } : it
    );
    persist(next);
  }

  async function submit(kind: "order" | "inquiry") {
    if (!me) return;
    if (me.staff_preview) {
      setError("V náhledu správce e-shopu nelze odesílat objednávky ani poptávky.");
      return;
    }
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
      const endpoint =
        kind === "inquiry"
          ? "/api/public/iml-eshop/inquiries"
          : "/api/public/iml-eshop/orders";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipping_address_id: shippingId,
          notes: notes.trim() || undefined,
          items: items.map((it) => ({
            product_id: it.product_id,
            quantity: it.quantity,
            unit_price: it.unit_price,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.error ||
            (kind === "inquiry"
              ? "Poptávku se nepodařilo odeslat"
              : "Objednávku se nepodařilo odeslat")
        );
        return;
      }
      clearCart(me);
      router.push(
        kind === "inquiry"
          ? `/public/iml-eshop/inquiries/${data.id}`
          : `/public/iml-eshop/orders/${data.id}`
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-extrabold text-[#303d48]">Košík</h1>
      <p className="mt-1 text-sm text-gray-500">
        Smluvní cena za kus (Kč) je volitelná — pokud ji vyplníte, uloží se do
        objednávky včetně součtů.
      </p>
      <Link
        href="/public/iml-eshop"
        className="mt-3 inline-flex text-sm font-semibold text-[#E40101] hover:underline"
      >
        ← Zpět do katalogu
      </Link>

      {items.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          <p>Košík je prázdný. Přidejte produkty z katalogu.</p>
          <Link
            href="/public/iml-eshop"
            className="mt-4 inline-flex rounded-md bg-[#E40101] px-4 py-2 text-sm font-semibold text-white hover:bg-[#c40101]"
          >
            Pokračovat v objednávání
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="overflow-x-auto overflow-hidden rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Produkt</th>
                  <th className="w-36 px-4 py-3">Množství</th>
                  <th className="w-36 px-4 py-3">Cena/ks (Kč)</th>
                  <th className="w-32 px-4 py-3 text-right">Celkem</th>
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
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={
                          priceDraftById[it.product_id] ??
                          formatPriceInput(it.unit_price)
                        }
                        onChange={(e) =>
                          updatePriceDraft(it.product_id, e.target.value)
                        }
                        onBlur={() => commitPrice(it.product_id)}
                        placeholder="0,00"
                        className="w-32 rounded-md border border-gray-300 px-2 py-1.5 sm:w-36"
                        aria-label="Cena za kus"
                        title="Např. 0,00 nebo ,00"
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#303d48]">
                      {formatMoneyCz(lineSubtotal(it))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-gray-200 bg-gray-50">
                  <td colSpan={3} className="px-4 py-3 text-right text-sm font-semibold text-gray-700">
                    Součet objednávky
                  </td>
                  <td className="px-4 py-3 text-right text-base font-extrabold text-[#303d48]">
                    {formatMoneyCz(total)}
                  </td>
                </tr>
              </tfoot>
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
                placeholder="Volitelná poznámka k objednávce / poptávce"
              />
            </label>
          </div>

          {error ? (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          ) : null}

          {me?.staff_preview ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Náhled správce — odeslání objednávky a poptávky je vypnuto.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  disabled={busy || addresses.length === 0}
                  onClick={() => void submit("order")}
                  className="w-full rounded-md bg-[#E40101] px-4 py-3 text-sm font-semibold text-white hover:bg-[#c40101] disabled:opacity-60 sm:w-auto"
                >
                  {busy ? "Odesílám…" : "Odeslat objednávku"}
                </button>
                <button
                  type="button"
                  disabled={busy || addresses.length === 0}
                  onClick={() => void submit("inquiry")}
                  className="w-full rounded-md border border-[#303d48]/25 bg-white px-4 py-3 text-sm font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-60 sm:w-auto"
                >
                  {busy ? "Odesílám…" : "Odeslat jako poptávku"}
                </button>
              </div>
              <p className="text-xs text-gray-500">
                <strong>Objednávka</strong> je závazná. <strong>Poptávka</strong> je
                žádost o nabídku (např. když neznáte ceny) — Integraf ji zpracuje a
                případně překlopí do objednávky.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
