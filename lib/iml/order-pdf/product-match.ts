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

export type OrderLineMatchResult = ProductMatchResult & {
  warnings: string[];
};

const EMPTY_MATCH: ProductMatchResult = {
  product: null,
  matchedBy: null,
  matchedCode: null,
};

/** Normalizace kódu pro porovnání (bez mezer, lowercase). */
export function normalizeProductCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "");
}

/** Vypadá jako IG NN-NN-NNN (po normalizaci). */
export function looksLikeIgCode(raw: string): boolean {
  return /^\d{2}-\d{2}-\d{3}$/.test(normalizeProductCode(raw));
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

function lookupCode(
  indexes: ProductCodeIndexes,
  raw: string
): ProductMatchResult {
  const key = normalizeProductCode(raw);
  const preferIg = looksLikeIgCode(raw);

  if (preferIg) {
    const byIg = indexes.byIgCode.get(key);
    if (byIg) {
      return { product: byIg, matchedBy: "ig_code", matchedCode: raw.trim() };
    }
    const byClient = indexes.byClientCode.get(key);
    if (byClient) {
      return { product: byClient, matchedBy: "client_code", matchedCode: raw.trim() };
    }
  } else {
    const byClient = indexes.byClientCode.get(key);
    if (byClient) {
      return { product: byClient, matchedBy: "client_code", matchedCode: raw.trim() };
    }
    const byIg = indexes.byIgCode.get(key);
    if (byIg) {
      return { product: byIg, matchedBy: "ig_code", matchedCode: raw.trim() };
    }
  }

  return { ...EMPTY_MATCH };
}

function matchOnce(
  indexes: ProductCodeIndexes,
  codes: (string | null | undefined)[]
): ProductMatchResult {
  for (const raw of codes) {
    if (!raw?.trim()) continue;
    const hit = lookupCode(indexes, raw);
    if (hit.product) return hit;
  }
  return { ...EMPTY_MATCH };
}

/**
 * Najde produkt podle kódů z PDF. Každý kód zkouší v client_code i ig_code –
 * u tvaru NN-NN-NNN nejdřív ig_code.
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

/**
 * Spáruje řádek objednávky.
 * Má-li PDF IG v popisu: hledá **jen** podle IG (žádný fallback na kód klienta).
 * Bez IG: páruje jen přes kód klienta.
 */
export function resolveOrderPdfProductMatch(
  indexes: ProductCodeIndexes,
  customerMaterialNo: string | null | undefined,
  yourMaterialNo: string | null | undefined,
  preferredIndexes?: ProductCodeIndexes | null,
  lineLabel?: string
): OrderLineMatchResult {
  const warnings: string[] = [];
  const label = lineLabel?.trim() || "Položka";
  const igRaw = yourMaterialNo?.trim() || "";
  const clientRaw = customerMaterialNo?.trim() || "";

  if (igRaw) {
    const matchIg = matchProductByCodes(indexes, [igRaw], preferredIndexes);
    if (matchIg.product) {
      if (clientRaw) {
        const matchClient = matchProductByCodes(
          indexes,
          [clientRaw],
          preferredIndexes
        );
        if (
          matchClient.product &&
          matchClient.product.id !== matchIg.product.id
        ) {
          warnings.push(
            `${label}: konflikt kódů — IG "${igRaw}" → ${productLabel(matchIg.product)}, ` +
              `kód klienta "${clientRaw}" → ${productLabel(matchClient.product)}. ` +
              `Použit produkt podle IG.`
          );
        }
      }
      return { ...matchIg, warnings };
    }

    warnings.push(
      `${label}: IG "${igRaw}" v katalogu nenalezen — položka zůstane nespárovaná ` +
        `(kód klienta se nepoužije jako náhrada, aby se nepřiřadil jiný produkt).`
    );
    return { ...EMPTY_MATCH, warnings };
  }

  if (clientRaw) {
    const matchClient = matchProductByCodes(
      indexes,
      [clientRaw],
      preferredIndexes
    );
    if (matchClient.product) return { ...matchClient, warnings };
  }

  return { ...EMPTY_MATCH, warnings };
}

/** True, pokud je stejný product_id na náhledu víckrát. */
export function hasDuplicateProductIds(
  items: Array<{ productId: number | null | string }>
): boolean {
  const seen = new Set<number>();
  for (const it of items) {
    const id =
      typeof it.productId === "string"
        ? parseInt(it.productId, 10)
        : it.productId;
    if (id == null || !Number.isFinite(id) || id <= 0) continue;
    if (seen.has(id)) return true;
    seen.add(id);
  }
  return false;
}

/** Varování, když je stejný product_id na náhledu víckrát. */
export function duplicateProductIdWarnings(
  items: Array<{
    productId: number | null;
    itemNo?: string;
    customerMaterialNo?: string | null;
    description?: string;
  }>
): string[] {
  const groups = new Map<number, string[]>();
  for (const it of items) {
    if (it.productId == null) continue;
    const tag =
      it.customerMaterialNo?.trim() ||
      it.itemNo?.trim() ||
      (it.description ? it.description.slice(0, 40) : `#${it.productId}`);
    const list = groups.get(it.productId) ?? [];
    list.push(tag);
    groups.set(it.productId, list);
  }

  const warnings: string[] = [];
  for (const [id, tags] of groups) {
    if (tags.length < 2) continue;
    warnings.push(
      `Produkt #${id} je na náhledu ${tags.length}× (${tags.join(", ")}). ` +
        `Import je zablokovaný — opravte párování (množství může sedět, produkt ne).`
    );
  }
  return warnings;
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
