"use client";

import { useMemo, useState } from "react";
import { MaterialSelect } from "../../_components/MaterialSelect";

export type OrderBulkFoilProduct = {
  id: number;
  foil_material_id?: number | null;
  foil_type?: string | null;
};

type Props = {
  /** Product IDs currently checked in the items table */
  selectedProductIds: number[];
  productsById: Map<number, OrderBulkFoilProduct>;
  onApplied: () => void | Promise<void>;
  disabled?: boolean;
};

type ConfirmState = {
  emptyIds: number[];
  setIds: number[];
  foilMaterialId: number;
};

export function OrderBulkAssignFoilBar({
  selectedProductIds,
  productsById,
  onApplied,
  disabled,
}: Props) {
  const [foilMaterialId, setFoilMaterialId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const uniqueSelected = useMemo(
    () => [...new Set(selectedProductIds.filter((id) => Number.isFinite(id) && id > 0))],
    [selectedProductIds]
  );

  const splitSelection = (ids: number[]) => {
    const emptyIds: number[] = [];
    const setIds: number[] = [];
    for (const id of ids) {
      const p = productsById.get(id);
      if (p?.foil_material_id != null) setIds.push(id);
      else emptyIds.push(id);
    }
    return { emptyIds, setIds };
  };

  const runAssign = async (ids: number[], mode: "fill_empty" | "overwrite", materialId: number) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/iml/products/bulk-assign-foil-material", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_ids: ids,
          foil_material_id: materialId,
          mode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Přiřazení fólie selhalo");
        return;
      }
      const updated = Number(data.updated) || 0;
      const skipped = Number(data.skipped) || 0;
      setMessage(
        skipped > 0
          ? `Fólie přiřazena u ${updated} produktů (${skipped} přeskočeno).`
          : `Fólie přiřazena u ${updated} produktů.`
      );
      setConfirm(null);
      await onApplied();
    } catch {
      setError("Přiřazení fólie selhalo");
    } finally {
      setBusy(false);
    }
  };

  const handleAssignClick = () => {
    setError("");
    setMessage("");
    const mid = parseInt(foilMaterialId, 10);
    if (!Number.isFinite(mid) || mid < 1) {
      setError("Vyberte fólii z katalogu");
      return;
    }
    if (uniqueSelected.length === 0) {
      setError("Vyberte alespoň jednu položku");
      return;
    }
    const { emptyIds, setIds } = splitSelection(uniqueSelected);
    if (setIds.length === 0) {
      void runAssign(uniqueSelected, "fill_empty", mid);
      return;
    }
    setConfirm({ emptyIds, setIds, foilMaterialId: mid });
  };

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <MaterialSelect
            category="FOIL"
            label="Hromadně přiřadit fólii"
            value={foilMaterialId}
            onChange={(id) => setFoilMaterialId(id)}
          />
        </div>
        <button
          type="button"
          onClick={handleAssignClick}
          disabled={disabled || busy || uniqueSelected.length === 0 || !foilMaterialId}
          className="rounded-lg bg-gray-800 px-3 py-2 text-sm font-medium text-white hover:bg-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Přiřazuji…" : `Přiřadit fólii (${uniqueSelected.length})`}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-green-600">{message}</p>}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg bg-white p-5 shadow-lg"
          >
            <h3 className="text-base font-semibold text-gray-900">Produkty už mají fólii</h3>
            <p className="mt-2 text-sm text-gray-600">
              Z výběru má {confirm.setIds.length} produkt(ů) už přiřazenou fólii
              {confirm.emptyIds.length > 0
                ? ` a ${confirm.emptyIds.length} bez fólie`
                : ""}
              . Chcete přepsat existující, nebo přiřadit jen produktům bez materiálu?
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirm(null)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                Zrušit
              </button>
              <button
                type="button"
                disabled={busy || confirm.emptyIds.length === 0}
                onClick={() =>
                  void runAssign(confirm.emptyIds.concat(confirm.setIds), "fill_empty", confirm.foilMaterialId)
                }
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
              >
                Jen bez materiálu
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAssign(confirm.emptyIds.concat(confirm.setIds), "overwrite", confirm.foilMaterialId)
                }
                className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                Přepsat i existující
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function formatProductFoilLabel(p: OrderBulkFoilProduct | undefined): string {
  if (!p) return "—";
  const t = p.foil_type?.trim();
  if (t) return t;
  if (p.foil_material_id != null) return `#${p.foil_material_id}`;
  return "—";
}
