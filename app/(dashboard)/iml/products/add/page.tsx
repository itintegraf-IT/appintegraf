"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProductFilesUpload } from "../_components/ProductFilesUpload";
import { ProductFilesUploadPlaceholder } from "../_components/ProductFilesUploadPlaceholder";
import ProductFormSections, {
  emptyProductForm,
  type ProductFormState,
  type CustomerOption,
} from "../_components/ProductFormSections";
import type { ProductColorRow } from "../_components/ProductPantoneEditor";
import { cmykFlagsToDb, defaultProductCmykFlags } from "@/lib/iml-print-colors-summary";
import { resolveBackHref } from "@/lib/navigation/return-to";
import { appendCreatedProductIdToReturn } from "@/lib/iml/pdf-order-import-draft";

export default function ImlProductAddPage() {
  const searchParams = useSearchParams();
  const backHref = useMemo(
    () => resolveBackHref(searchParams.get("returnTo"), "/iml/products"),
    [searchParams]
  );
  const isReturnToImport = backHref.includes("/iml/orders/import");

  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [createdProductId, setCreatedProductId] = useState<number | null>(null);
  const [hasImage, setHasImage] = useState(false);
  const [hasPdf, setHasPdf] = useState(false);
  const [form, setForm] = useState<ProductFormState>(emptyProductForm);
  const [colors, setColors] = useState<ProductColorRow[]>([]);
  const [customerPrefillDone, setCustomerPrefillDone] = useState(false);

  const setField = <K extends keyof ProductFormState>(k: K, v: ProductFormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    fetch("/api/iml/customers")
      .then((r) => r.json())
      .then((data) => setCustomers(data.customers ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (customerPrefillDone) return;
    const customerId = searchParams.get("customer_id");
    if (!customerId) {
      setCustomerPrefillDone(true);
      return;
    }
    setForm((f) => ({ ...f, customer_id: customerId }));
    setCustomerPrefillDone(true);
  }, [searchParams, customerPrefillDone]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const invalidIdx = colors.findIndex((c) => {
      const hasCode = c.code.trim() !== "";
      const hasCoverage = c.coverage_pct !== "" && Number.isFinite(parseFloat(c.coverage_pct));
      const isNonEmpty = hasCode || hasCoverage;
      return isNonEmpty && !(hasCode && hasCoverage);
    });
    if (invalidIdx >= 0) {
      const row = colors[invalidIdx];
      const missing: string[] = [];
      if (!row.code.trim()) missing.push("kód");
      if (row.coverage_pct === "" || !Number.isFinite(parseFloat(row.coverage_pct)))
        missing.push("pokrytí");
      setError(
        `Záložka Barvy: řádek ${invalidIdx + 1} – doplňte ${missing.join(" a ")}, ` +
          "nebo řádek odeberte."
      );
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/iml/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          customer_id: form.customer_id ? parseInt(form.customer_id, 10) : null,
          die_cut_id: form.die_cut_id ? parseInt(form.die_cut_id, 10) : null,
          shape_id: form.shape_id ? parseInt(form.shape_id, 10) : null,
          selected_tool_id: form.selected_tool_id
            ? parseInt(form.selected_tool_id, 10)
            : null,
          selected_imposition_id: form.selected_imposition_id
            ? parseInt(form.selected_imposition_id, 10)
            : null,
          box_type_id: form.box_type_id ? parseInt(form.box_type_id, 10) : null,
          boxes_per_pallet: form.boxes_per_pallet
            ? parseInt(form.boxes_per_pallet, 10)
            : null,
          pallet_weight: form.pallet_weight
            ? parseFloat(form.pallet_weight.replace(",", "."))
            : null,
          foil_material_id: form.foil_material_id ? parseInt(form.foil_material_id, 10) : null,
          color_material_id: form.color_material_id ? parseInt(form.color_material_id, 10) : null,
          paper_material_id: form.paper_material_id ? parseInt(form.paper_material_id, 10) : null,
          lacquer_material_id: form.lacquer_material_id ? parseInt(form.lacquer_material_id, 10) : null,
          paper_material_alternate_ids: form.paper_material_alternate_ids
            .map((x) => parseInt(x, 10))
            .filter((n) => Number.isFinite(n) && n > 0),
          foil_material_alternate_ids: form.foil_material_alternate_ids
            .map((x) => parseInt(x, 10))
            .filter((n) => Number.isFinite(n) && n > 0),
          positions_on_sheet: form.positions_on_sheet ? parseInt(form.positions_on_sheet, 10) : null,
          labels_per_sheet: form.labels_per_sheet ? parseInt(form.labels_per_sheet, 10) : null,
          pieces_per_box: form.pieces_per_box ? parseInt(form.pieces_per_box, 10) : null,
          pieces_per_pallet: form.pieces_per_pallet ? parseInt(form.pieces_per_pallet, 10) : null,
          stock_quantity: form.stock_quantity ? parseInt(form.stock_quantity, 10) : null,
          ...cmykFlagsToDb(defaultProductCmykFlags()),
          colors: colors
            .filter(
              (c) =>
                c.code.trim() !== "" &&
                c.coverage_pct !== "" &&
                Number.isFinite(parseFloat(c.coverage_pct))
            )
            .map((c, i) => ({
              pantone_id: c.pantone_id,
              code: c.code,
              coverage_pct: parseFloat(c.coverage_pct),
              sort_order: c.sort_order ?? i,
            })),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Chyba při ukládání");
        setLoading(false);
        return;
      }

      setCreatedProductId(data.id);
      setLoading(false);
    } catch {
      setError("Chyba při ukládání");
      setLoading(false);
    }
  };

  const importReturnHref =
    createdProductId != null && isReturnToImport
      ? appendCreatedProductIdToReturn(backHref, createdProductId)
      : backHref;

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Přidat produkt</h1>
          <p className="mt-1 text-gray-600">Nový produkt do katalogu IML</p>
        </div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          {isReturnToImport ? "Zpět k importu" : "Zpět"}
        </Link>
      </div>

      {createdProductId ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-green-200 bg-green-50 p-4">
            <p className="mb-4 font-medium text-green-800">
              Produkt byl vytvořen. Níže můžete nahrát obrázek a PDF.
            </p>
            <p className="mb-4 text-sm text-green-700">
              Dokumenty můžete doplnit i později v editaci.
            </p>
            <ProductFilesUpload
              productId={createdProductId}
              hasImage={hasImage}
              hasPdf={hasPdf}
              onImageChange={() => setHasImage(true)}
              onPdfChange={() => setHasPdf(true)}
              onImageDelete={() => setHasImage(false)}
              onPdfDelete={() => setHasPdf(false)}
            />
            <div className="mt-4 flex flex-wrap gap-2">
              {isReturnToImport && (
                <Link
                  href={importReturnHref}
                  className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
                >
                  Zpět k importu objednávky
                </Link>
              )}
              <Link
                href={`/iml/products/${createdProductId}`}
                className={
                  isReturnToImport
                    ? "rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
                    : "rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
                }
              >
                Zobrazit produkt
              </Link>
              <Link
                href={`/iml/products/${createdProductId}/edit`}
                className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
              >
                Upravit produkt
              </Link>
              {!isReturnToImport && (
                <Link
                  href="/iml/products/add"
                  className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
                >
                  Přidat další
                </Link>
              )}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
          )}

          <ProductFilesUploadPlaceholder />

          <ProductFormSections
            form={form}
            setField={setField}
            customers={customers}
            colors={colors}
            onColorsChange={setColors}
          />

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {loading ? "Ukládám…" : "Uložit"}
            </button>
            <Link
              href={backHref}
              className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
            >
              Zrušit
            </Link>
          </div>
        </form>
      )}
    </>
  );
}
