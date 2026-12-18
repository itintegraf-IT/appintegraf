export type CartItem = {
  product_id: number;
  quantity: number;
  /** Jednotková cena (Kč/ks) zadaná zákazníkem; null = ještě nevyplněno. */
  unit_price: number | null;
  ig_code?: string | null;
  label?: string | null;
};

/** Klíč košíku — u staff náhledu oddělený od skutečného zákazníka. */
export type CartOwner = {
  id: number;
  staff_preview?: boolean;
  staff_user_id?: number;
  customer_id?: number;
};

export function cartStorageKey(owner: number | CartOwner): string {
  if (typeof owner === "number") {
    return `iml-eshop-cart:${owner}`;
  }
  if (
    owner.staff_preview &&
    owner.staff_user_id != null &&
    owner.customer_id != null
  ) {
    return `iml-eshop-cart:staff:${owner.staff_user_id}:${owner.customer_id}`;
  }
  return `iml-eshop-cart:${owner.id}`;
}

/**
 * Sanitizace zápisu ceny: povolí číslice a jednu čárku/tečku,
 * `,14` / `.14` doplní na `0,14` / `0.14`.
 */
export function sanitizePriceDraft(raw: string): string {
  let s = raw.replace(/\s/g, "").replace(/[^\d.,]/g, "");
  if (!s) return "";
  const comma = s.indexOf(",");
  const dot = s.indexOf(".");
  let sepIdx = -1;
  if (comma >= 0 && dot >= 0) {
    // nechat první oddělovač, ostatní vyhodit
    sepIdx = Math.min(comma, dot);
    const sep = s[sepIdx];
    const rest = s.slice(sepIdx + 1).replace(/[.,]/g, "");
    s = s.slice(0, sepIdx) + sep + rest;
  } else if (comma >= 0) sepIdx = comma;
  else if (dot >= 0) sepIdx = dot;

  if (s.startsWith(",") || s.startsWith(".")) s = "0" + s;
  return s;
}

/** Draft → číslo (haléře, max 2 des. místa). 0 / neplatné → null. */
export function parsePriceInput(raw: string): number | null {
  const s = sanitizePriceDraft(raw).replace(",", ".");
  if (!s || s === "." || s === "0.") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/** Číslo → zobrazení v poli s českou čárkou (0.14 → "0,14"). */
export function formatPriceInput(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return String(n).replace(".", ",");
}

function parseUnitPrice(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.round(raw * 100) / 100;
  }
  return parsePriceInput(String(raw));
}

export function readCart(owner: number | CartOwner): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(cartStorageKey(owner));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((it) => ({
        product_id: Number(it.product_id),
        quantity: Math.max(0, Math.floor(Number(it.quantity) || 0)),
        unit_price: parseUnitPrice(it.unit_price),
        ig_code: it.ig_code ?? null,
        label: it.label ?? null,
      }))
      .filter((it) => it.product_id > 0 && it.quantity > 0);
  } catch {
    return [];
  }
}

export function writeCart(owner: number | CartOwner, items: CartItem[]): void {
  localStorage.setItem(cartStorageKey(owner), JSON.stringify(items));
  window.dispatchEvent(new Event("iml-eshop-cart"));
}

export function addToCart(
  owner: number | CartOwner,
  item: CartItem
): CartItem[] {
  const items = readCart(owner);
  const idx = items.findIndex((x) => x.product_id === item.product_id);
  if (idx >= 0) {
    items[idx] = {
      ...items[idx],
      quantity: items[idx].quantity + item.quantity,
      unit_price: items[idx].unit_price ?? item.unit_price ?? null,
      ig_code: item.ig_code ?? items[idx].ig_code,
      label: item.label ?? items[idx].label,
    };
  } else {
    items.push({
      ...item,
      unit_price: item.unit_price ?? null,
    });
  }
  writeCart(owner, items);
  return items;
}

export function clearCart(owner: number | CartOwner): void {
  writeCart(owner, []);
}

/** Nahradí celý košík (opakovaná objednávka). */
export function replaceCart(owner: number | CartOwner, items: CartItem[]): void {
  writeCart(
    owner,
    items.filter((it) => it.product_id > 0 && it.quantity > 0)
  );
}

const REORDER_DRAFT_KEY = "iml-eshop-reorder-draft";

export type ReorderDraft = {
  shipping_address_id: number | null;
  notes: string;
};

/** Předvyplnění adresy/poznámky po „Objednat znovu“. */
export function writeReorderDraft(draft: ReorderDraft): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(REORDER_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* ignore */
  }
}

export function consumeReorderDraft(): ReorderDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(REORDER_DRAFT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(REORDER_DRAFT_KEY);
    const parsed = JSON.parse(raw) as ReorderDraft;
    return {
      shipping_address_id:
        typeof parsed.shipping_address_id === "number" &&
        Number.isFinite(parsed.shipping_address_id)
          ? parsed.shipping_address_id
          : null,
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
    };
  } catch {
    return null;
  }
}

export function lineSubtotal(it: CartItem): number | null {
  if (it.unit_price == null || it.quantity <= 0) return null;
  return Math.round(it.quantity * it.unit_price * 100) / 100;
}

export function cartTotal(items: CartItem[]): number | null {
  let sum = 0;
  let any = false;
  for (const it of items) {
    const s = lineSubtotal(it);
    if (s == null) return null;
    sum += s;
    any = true;
  }
  if (!any) return null;
  return Math.round(sum * 100) / 100;
}

export function formatMoneyCz(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return "—";
  return (
    new Intl.NumberFormat("cs-CZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount) + " Kč"
  );
}
