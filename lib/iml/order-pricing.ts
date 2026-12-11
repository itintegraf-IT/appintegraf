/**
 * Klientské/serverové helpers pro hromadné ocenění řádků objednávky.
 */

export type OrderPriceLine = {
  product_id: number;
  quantity: number;
  unit_price: number | null;
};

/** Rovnoměrné rozpočítání celkové ceny na kusy (4 des. místa; zbytek na poslední řádek). */
export function evenlySplitTotalPrice(
  lines: OrderPriceLine[],
  totalPrice: number
): OrderPriceLine[] {
  const qtySum = lines.reduce((s, l) => s + (l.quantity > 0 ? l.quantity : 0), 0);
  if (qtySum <= 0 || !Number.isFinite(totalPrice)) {
    return lines.map((l) => ({ ...l }));
  }

  const unit = Math.round((totalPrice / qtySum) * 10000) / 10000;
  const out = lines.map((l) => ({
    ...l,
    unit_price: l.quantity > 0 ? unit : l.unit_price,
  }));

  // Dorovnání haléřů: součet subtotal ≈ totalPrice
  let allocated = 0;
  for (let i = 0; i < out.length; i++) {
    const row = out[i];
    if (row.quantity <= 0 || row.unit_price == null) continue;
    if (i === out.length - 1) {
      const remaining = Math.round((totalPrice - allocated) * 10000) / 10000;
      row.unit_price = Math.round((remaining / row.quantity) * 10000) / 10000;
    } else {
      allocated += row.unit_price * row.quantity;
    }
  }
  return out;
}

export function applyUnitPriceToLines(
  lines: OrderPriceLine[],
  unitPrice: number
): OrderPriceLine[] {
  const u = Number.isFinite(unitPrice) ? Math.round(unitPrice * 10000) / 10000 : null;
  return lines.map((l) => ({
    ...l,
    unit_price: l.quantity > 0 ? u : l.unit_price,
  }));
}

export function sumLineTotal(lines: OrderPriceLine[]): number {
  return lines.reduce((s, l) => {
    if (l.unit_price == null || l.quantity <= 0) return s;
    return s + l.unit_price * l.quantity;
  }, 0);
}
