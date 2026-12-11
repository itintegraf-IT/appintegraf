export type CartItem = {
  product_id: number;
  quantity: number;
  ig_code?: string | null;
  label?: string | null;
};

export function cartStorageKey(portalUserId: number): string {
  return `iml-eshop-cart:${portalUserId}`;
}

export function readCart(portalUserId: number): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(cartStorageKey(portalUserId));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((it) => ({
        product_id: Number(it.product_id),
        quantity: Math.max(0, Math.floor(Number(it.quantity) || 0)),
        ig_code: it.ig_code ?? null,
        label: it.label ?? null,
      }))
      .filter((it) => it.product_id > 0 && it.quantity > 0);
  } catch {
    return [];
  }
}

export function writeCart(portalUserId: number, items: CartItem[]): void {
  localStorage.setItem(cartStorageKey(portalUserId), JSON.stringify(items));
  window.dispatchEvent(new Event("iml-eshop-cart"));
}

export function addToCart(
  portalUserId: number,
  item: CartItem
): CartItem[] {
  const items = readCart(portalUserId);
  const idx = items.findIndex((x) => x.product_id === item.product_id);
  if (idx >= 0) {
    items[idx] = {
      ...items[idx],
      quantity: items[idx].quantity + item.quantity,
      ig_code: item.ig_code ?? items[idx].ig_code,
      label: item.label ?? items[idx].label,
    };
  } else {
    items.push(item);
  }
  writeCart(portalUserId, items);
  return items;
}

export function clearCart(portalUserId: number): void {
  writeCart(portalUserId, []);
}
