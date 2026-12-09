/** Index produktů podle kódu klienta a kódu IG pro import objednávek z PDF. */

export type ProductCodeRow = {
  id: number;
  ig_code: string | null;
  client_code: string | null;
  client_name: string | null;
  ig_short_name: string | null;
  customer_id: number | null;
};

export type ProductCodeIndexes = {
  byClientCode: Map<string, ProductCodeRow>;
  byIgCode: Map<string, ProductCodeRow>;
};

export type ProductMatchResult = {
  product: ProductCodeRow | null;
  matchedBy: "client_code" | "ig_code" | null;
  matchedCode: string | null;
};

/** Normalizace kódu pro porovnání (bez mezer, lowercase). */
export function normalizeProductCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "");
}

/**
 * Sestaví indexy. Pokud je `preferredCustomerId`, produkty tohoto zákazníka
 * přepíší globální záznamy se stejným kódem (PS Plasty má přednost).
 */
export function buildProductCodeIndexes(
  products: ProductCodeRow[],
  preferredCustomerId?: number | null
): ProductCodeIndexes {
  const byClientCode = new Map<string, ProductCodeRow>();
  const byIgCode = new Map<string, ProductCodeRow>();

  for (const p of products) {
    if (p.client_code) {
      byClientCode.set(normalizeProductCode(p.client_code), p);
    }
    if (p.ig_code) {
      byIgCode.set(normalizeProductCode(p.ig_code), p);
    }
  }

  if (preferredCustomerId != null) {
    for (const p of products) {
      if (p.customer_id !== preferredCustomerId) continue;
      if (p.client_code) {
        byClientCode.set(normalizeProductCode(p.client_code), p);
      }
      if (p.ig_code) {
        byIgCode.set(normalizeProductCode(p.ig_code), p);
      }
    }
  }

  return { byClientCode, byIgCode };
}

function matchOnce(
  indexes: ProductCodeIndexes,
  codes: (string | null | undefined)[]
): ProductMatchResult {
  for (const raw of codes) {
    if (!raw?.trim()) continue;
    const key = normalizeProductCode(raw);

    const byClient = indexes.byClientCode.get(key);
    if (byClient) {
      return { product: byClient, matchedBy: "client_code", matchedCode: raw.trim() };
    }

    const byIg = indexes.byIgCode.get(key);
    if (byIg) {
      return { product: byIg, matchedBy: "ig_code", matchedCode: raw.trim() };
    }
  }

  return { product: null, matchedBy: null, matchedCode: null };
}

/**
 * Najde produkt podle kódů z PDF. Každý kód zkouší v client_code i ig_code –
 * v databázi bývají čísla zákazníka i Integraf uložená v obou polích.
 *
 * `preferredIndexes` (např. jen produkty PS Plasty) se zkouší dřív;
 * při miss padá na globální `indexes`.
 */
export function matchProductByCodes(
  indexes: ProductCodeIndexes,
  codes: (string | null | undefined)[],
  preferredIndexes?: ProductCodeIndexes | null
): ProductMatchResult {
  if (preferredIndexes) {
    const preferred = matchOnce(preferredIndexes, codes);
    if (preferred.product) return preferred;
  }
  return matchOnce(indexes, codes);
}

export function productLabel(p: ProductCodeRow): string {
  return `${p.ig_code ?? `#${p.id}`} — ${p.client_name ?? p.ig_short_name ?? "Bez názvu"}`;
}

/** Po spárování doplní IG / kód klienta z produktu do položky z PDF. */
export function enrichParsedItemFromProduct<
  T extends {
    itemNo: string;
    customerMaterialNo: string | null;
    yourMaterialNo: string | null;
  },
>(item: T, product: ProductCodeRow | null): T {
  if (!product) return item;
  const yourMaterialNo = item.yourMaterialNo ?? product.ig_code ?? null;
  const customerMaterialNo = item.customerMaterialNo ?? product.client_code ?? null;
  const itemNo = yourMaterialNo || customerMaterialNo || item.itemNo;
  return { ...item, yourMaterialNo, customerMaterialNo, itemNo };
}
