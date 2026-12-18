import {
  type CartItem,
  type CartOwner,
  readCart,
  replaceCart,
  writeReorderDraft,
} from "./cart";

export type ReorderOrderSource = {
  order_number: string;
  shipping_address_id?: number | null;
  items: Array<{
    quantity: number;
    unit_price: number | null;
    product: {
      id: number;
      ig_code?: string | null;
      ig_short_name?: string | null;
      client_name?: string | null;
    } | null;
  }>;
};

/**
 * Naplní košík z objednávky. Vrací false, pokud uživatel zrušil nahrazení
 * neprázdného košíku, nebo když nejsou použitelné položky.
 */
export function fillCartFromOrder(
  owner: number | CartOwner,
  order: ReorderOrderSource
): { ok: true } | { ok: false; error: string } {
  const cartItems: CartItem[] = [];
  for (const it of order.items) {
    const productId = Number(it.product?.id);
    const quantity = Math.floor(Number(it.quantity)) || 0;
    if (!productId || quantity <= 0) continue;
    cartItems.push({
      product_id: productId,
      quantity,
      unit_price: it.unit_price,
      ig_code: it.product?.ig_code ?? null,
      label:
        it.product?.client_name ||
        it.product?.ig_short_name ||
        it.product?.ig_code ||
        null,
    });
  }

  if (cartItems.length === 0) {
    return {
      ok: false,
      error: "Objednávka nemá položky, které by šlo znovu objednat.",
    };
  }

  const existing = readCart(owner);
  if (existing.length > 0) {
    const ok = window.confirm(
      "Košík už obsahuje položky. Nahradit je touto objednávkou?"
    );
    if (!ok) return { ok: false, error: "" };
  }

  replaceCart(owner, cartItems);
  writeReorderDraft({
    shipping_address_id: order.shipping_address_id ?? null,
    notes: `Opakování ${order.order_number}`,
  });
  return { ok: true };
}
