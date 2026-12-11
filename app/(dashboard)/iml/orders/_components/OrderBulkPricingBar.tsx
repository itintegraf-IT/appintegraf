"use client";

import { useMemo, useState } from "react";
import {
  applyUnitPriceToLines,
  evenlySplitTotalPrice,
  sumLineTotal,
} from "@/lib/iml/order-pricing";

export type OrderPricingProduct = {
  id: number;
  shape_id?: number | null;
  label_shape_code?: string | null;
};

export type OrderPricingItem = {
  product_id: number;
  quantity: string;
  unit_price: string;
};

type Props = {
  items: OrderPricingItem[];
  selectedIndexes: number[];
  productsById: Map<number, OrderPricingProduct>;
  onApply: (nextItems: OrderPricingItem[]) => void;
  disabled?: boolean;
};

type Mode = "even" | "shape";

export function OrderBulkPricingBar({
  items,
  selectedIndexes,
  productsById,
  onApply,
  disabled,
}: Props) {
  const [mode, setMode] = useState<Mode>("even");
  const [totalInput, setTotalInput] = useState("");
  const [unitInput, setUnitInput] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const selected = useMemo(
    () =>
      selectedIndexes
        .filter((i) => i >= 0 && i < items.length)
        .map((index) => ({ index, row: items[index] })),
    [items, selectedIndexes]
  );

  const applyEven = () => {
    setError("");
    setMessage("");
    if (selected.length === 0) {
      setError("Vyberte alespoň jeden řádek");
      return;
    }
    const productIds = new Set(selected.map((s) => s.row.product_id));
    if (productIds.size > 1 && totalInput.trim()) {
      setError("Rovnoměrné rozpočítání celkové ceny vyžaduje stejný produkt");
      return;
    }

    const lines = selected.map((s) => ({
      product_id: s.row.product_id,
      quantity: parseInt(s.row.quantity, 10) || 0,
      unit_price:
        s.row.unit_price.trim() !== "" ? parseFloat(s.row.unit_price) : null,
    }));

    let priced;
    if (totalInput.trim()) {
      const total = parseFloat(totalInput.replace(",", "."));
      if (!Number.isFinite(total) || total < 0) {
        setError("Zadejte platnou celkovou cenu");
        return;
      }
      priced = evenlySplitTotalPrice(lines, total);
    } else if (unitInput.trim()) {
      const unit = parseFloat(unitInput.replace(",", "."));
      if (!Number.isFinite(unit) || unit < 0) {
        setError("Zadejte platnou jednotkovou cenu");
        return;
      }
      priced = applyUnitPriceToLines(lines, unit);
    } else {
      setError("Zadejte celkovou nebo jednotkovou cenu");
      return;
    }

    const next = [...items];
    selected.forEach((s, i) => {
      const p = priced[i];
      next[s.index] = {
        ...next[s.index],
        unit_price: p.unit_price != null ? String(p.unit_price) : "",
      };
    });
    onApply(next);
    setMessage(
      `Ceny nastaveny (součet ${sumLineTotal(priced).toLocaleString("cs-CZ", {
        maximumFractionDigits: 4,
      })}).`
    );
  };

  const applyShape = () => {
    setError("");
    setMessage("");
    if (selected.length === 0) {
      setError("Vyberte alespoň jeden řádek");
      return;
    }
    const unit = parseFloat(unitInput.replace(",", "."));
    if (!Number.isFinite(unit) || unit < 0) {
      setError("Zadejte jednotkovou cenu pro vybrané tvary");
      return;
    }

    const shapeIds = selected.map((s) => productsById.get(s.row.product_id)?.shape_id ?? null);
    if (shapeIds.some((id) => id == null)) {
      setError("Některý vybraný produkt nemá přiřazený tvar");
      return;
    }
    const unique = new Set(shapeIds);
    if (unique.size > 1) {
      setError("Vyberte jen řádky se stejným tvarem");
      return;
    }

    const lines = selected.map((s) => ({
      product_id: s.row.product_id,
      quantity: parseInt(s.row.quantity, 10) || 0,
      unit_price: null as number | null,
    }));
    const priced = applyUnitPriceToLines(lines, unit);
    const next = [...items];
    selected.forEach((s, i) => {
      const p = priced[i];
      next[s.index] = {
        ...next[s.index],
        unit_price: p.unit_price != null ? String(p.unit_price) : "",
      };
    });
    onApply(next);
    setMessage(`Jednotková cena ${unit} přiřazena ${selected.length} řádkům stejného tvaru.`);
  };

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium text-gray-700">Ocenění</span>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="radio"
            name="price-mode"
            checked={mode === "even"}
            onChange={() => setMode("even")}
          />
          Rovnoměrně rozpočítat
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="radio"
            name="price-mode"
            checked={mode === "shape"}
            onChange={() => setMode("shape")}
          />
          Ocenit dle tvaru
        </label>
        <span className="text-xs text-gray-500">vybráno: {selected.length}</span>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {mode === "even" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Celková cena
            </label>
            <input
              type="number"
              step="0.01"
              value={totalInput}
              onChange={(e) => setTotalInput(e.target.value)}
              className="w-36 rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="např. 12000"
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700">
            Jednotková cena / ks
          </label>
          <input
            type="number"
            step="0.0001"
            value={unitInput}
            onChange={(e) => setUnitInput(e.target.value)}
            className="w-36 rounded-lg border border-gray-300 px-3 py-2 text-sm"
            placeholder="např. 0.12"
          />
        </div>
        <button
          type="button"
          disabled={disabled || selected.length === 0}
          onClick={() => (mode === "even" ? applyEven() : applyShape())}
          className="rounded-lg bg-gray-800 px-3 py-2 text-sm font-medium text-white hover:bg-gray-900 disabled:opacity-50"
        >
          Použít ceny
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-green-600">{message}</p>}
    </div>
  );
}
