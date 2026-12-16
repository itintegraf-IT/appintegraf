"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useRouter, useParams } from "next/navigation";
import { useReturnTo } from "@/lib/navigation/use-return-to";
import { ProductFilesUpload } from "../../_components/ProductFilesUpload";
import { ProductEmailApprovalsPanel } from "../../_components/ProductEmailApprovalsPanel";
import ProductFormSections, {
  emptyProductForm,
  type ProductFormState,
  type CustomerOption,
} from "../../_components/ProductFormSections";
import type { ProductColorRow } from "../../_components/ProductPantoneEditor";
import {
  cmykFlagsFromProduct,
  cmykFlagsToDb,
  defaultProductCmykFlags,
  type ProductCmykFlags,
} from "@/lib/iml-print-colors-summary";
import { pantoneRowsFromPrintColorsText } from "@/lib/iml-print-colors-from-text";
import { parseProductFormatToMm } from "@/lib/iml/product-format";
import { IML_ITEM_STATUS_DATA_CHANGE } from "@/lib/iml-constants";

type ProductColorResp = {
  id: number;
  pantone_id: number;
  coverage_pct: string | number;
  sort_order: number;
  iml_pantone_colors?: {
    id: number;
    code: string;
    name: string | null;
    hex: string | null;
  } | null;
};

type Product = Record<string, unknown>;

export default function EditProductClient({
  currentUserId,
  isAdmin = false,
}: {
  currentUserId: number;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const { backHref: listBackHref, withPreservedReturnTo } = useReturnTo("/iml/products");
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState<ProductFormState>(emptyProductForm);
  const [customData, setCustomData] = useState<Record<string, string | number | boolean>>({});
  const [colors, setColors] = useState<ProductColorRow[]>([]);
  const [colorsImportHint, setColorsImportHint] = useState<string | null>(null);
  const [cmykFlags, setCmykFlags] = useState<ProductCmykFlags>(defaultProductCmykFlags);
  const [hasImage, setHasImage] = useState(false);
  const [hasPdf, setHasPdf] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  const setField = <K extends keyof ProductFormState>(k: K, v: ProductFormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    Promise.all([
      fetch("/api/iml/customers").then((r) => r.json()),
      fetch(`/api/iml/products/${id}`).then((r) => r.json()),
    ])
      .then(([custData, prodData]: [{ customers?: CustomerOption[] }, Product]) => {
        setCustomers(custData.customers ?? []);
        const p = prodData as Record<string, unknown>;
        if (p?.id) {
          const s = (k: string) => (p[k] != null ? String(p[k]) : "");
          const si = (k: string) => (p[k] != null ? String(p[k] as number) : "");
          const sd = (k: string) => {
            const v = p[k];
            if (v == null || v === "") return "";
            const d = new Date(String(v));
            return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
          };
          let formatWidth = si("format_width_mm");
          let formatHeight = si("format_height_mm");
          if (!formatWidth && !formatHeight && p.product_format) {
            const parsed = parseProductFormatToMm(String(p.product_format));
            if (parsed) {
              formatWidth = String(parsed.width);
              formatHeight = String(parsed.height);
            }
          }
          setForm({
            product_kind: s("product_kind") || "iml",
            customer_id: si("customer_id"),
            ig_code: s("ig_code"),
            ig_short_name: s("ig_short_name"),
            client_code: s("client_code"),
            client_name: s("client_name"),
            requester: s("requester"),
            sku: s("sku"),
            die_cut_id: si("die_cut_id"),
            shape_id: si("shape_id"),
            selected_tool_id: si("selected_tool_id"),
            selected_imposition_id: si("selected_imposition_id"),
            label_shape_code: s("label_shape_code"),
            die_cut_tool_code: s("die_cut_tool_code"),
            assembly_code: s("assembly_code"),
            positions_on_sheet: si("positions_on_sheet"),
            labels_per_sheet: si("labels_per_sheet"),
            pieces_per_box: si("pieces_per_box"),
            pieces_per_pallet: si("pieces_per_pallet"),
            boxes_per_pallet: si("boxes_per_pallet"),
            pallet_weight:
              p.pallet_weight != null && p.pallet_weight !== ""
                ? String(p.pallet_weight)
                : "",
            box_type_id: si("box_type_id"),
            foil_material_id: si("foil_material_id"),
            color_material_id: si("color_material_id"),
            paper_material_id: si("paper_material_id"),
            lacquer_material_id: si("lacquer_material_id"),
            paper_material_alternate_ids: Array.isArray(
              p.iml_product_material_alternates
            )
              ? (p.iml_product_material_alternates as Array<{
                  category_code: string;
                  material_id: number;
                  sort_order?: number;
                }>)
                  .filter((a) => a.category_code === "PAPER")
                  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                  .map((a) => String(a.material_id))
              : [],
            foil_material_alternate_ids: Array.isArray(
              p.iml_product_material_alternates
            )
              ? (p.iml_product_material_alternates as Array<{
                  category_code: string;
                  material_id: number;
                  sort_order?: number;
                }>)
                  .filter((a) => a.category_code === "FOIL")
                  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                  .map((a) => String(a.material_id))
              : [],
            foil_type: s("foil_type"),
            color_coverage: s("color_coverage"),
            print_note: s("print_note"),
            production_notes: s("production_notes"),
            approval_status: s("approval_status"),
            approval_date: sd("approval_date"),
            item_status: s("item_status"),
            format_width_mm: formatWidth,
            format_height_mm: formatHeight,
            raw_data_width_mm: si("raw_data_width_mm"),
            raw_data_height_mm: si("raw_data_height_mm"),
            colors_spec: s("colors_spec"),
            color_count: si("color_count"),
            print_colors_text: s("print_colors_text"),
            label_type: s("label_type"),
            ean_code: s("ean_code"),
            has_print_sample: !!p.has_print_sample,
            has_print_proof: !!p.has_print_proof,
            has_pitstop_check: !!p.has_pitstop_check,
            print_data_version: s("print_data_version"),
            stock_quantity: si("stock_quantity"),
            realization_log: s("realization_log"),
            internal_note: s("internal_note"),
          });
          setHasImage(!!p.has_image);
          setHasPdf(!!p.has_pdf);
          setIsLocked(!!p.is_locked);
          const dbColorRows: ProductColorRow[] = Array.isArray(p.iml_product_colors)
            ? (p.iml_product_colors as ProductColorResp[]).map((r, i) => ({
                pantone_id: r.pantone_id,
                code: r.iml_pantone_colors?.code ?? "",
                name: r.iml_pantone_colors?.name ?? null,
                hex: r.iml_pantone_colors?.hex ?? null,
                coverage_pct: String(r.coverage_pct),
                sort_order: r.sort_order ?? i,
              }))
            : [];
          if (dbColorRows.length > 0) {
            setColors(dbColorRows);
          } else {
            const printText = s("print_colors_text");
            const parsed = pantoneRowsFromPrintColorsText(printText);
            if (parsed.length > 0) {
              setColors(
                parsed.map((r, i) => ({
                  pantone_id: null,
                  code: r.code,
                  name: null,
                  hex: null,
                  coverage_pct: r.coverage_pct,
                  sort_order: i,
                }))
              );
              const missingCoverage = parsed.some((r) => !r.coverage_pct);
              setColorsImportHint(
                missingCoverage
                  ? `Barvy byly předvyplněny z importovaného textu „${printText}". U řádků bez pokrytí doplňte % před uložením.`
                  : `Barvy byly předvyplněny z importovaného textu „${printText}". Zkontrolujte pokrytí a uložte.`
              );
            }
          }
          setCmykFlags(
            cmykFlagsFromProduct({
              cmyk_c_enabled: p.cmyk_c_enabled as boolean | undefined,
              cmyk_m_enabled: p.cmyk_m_enabled as boolean | undefined,
              cmyk_y_enabled: p.cmyk_y_enabled as boolean | undefined,
              cmyk_k_enabled: p.cmyk_k_enabled as boolean | undefined,
            })
          );
          if (p.custom_data && typeof p.custom_data === "object") {
            const cd = p.custom_data as Record<string, unknown>;
            const init: Record<string, string | number | boolean> = {};
            for (const [k, v] of Object.entries(cd)) {
              if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") init[k] = v;
            }
            setCustomData(init);
          }
        }
      })
      .catch(() => setError("Chyba při načítání"))
      .finally(() => setLoadingData(false));
  }, [id]);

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
      const res = await fetch(`/api/iml/products/${id}`, {
        method: "PUT",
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
          custom_data: Object.keys(customData).length > 0 ? customData : null,
          ...cmykFlagsToDb(cmykFlags),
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

      router.push(`/iml/products/${id}`);
      router.refresh();
    } catch {
      setError("Chyba při ukládání");
      setLoading(false);
    }
  };

  if (loadingData) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <p className="text-gray-500">Načítání…</p>
      </div>
    );
  }

  const dataChangeHighlight = form.item_status === IML_ITEM_STATUS_DATA_CHANGE;

  const onPdfDataChanged = (info?: { itemStatus?: string }) => {
    setHasPdf(true);
    setField(
      "item_status",
      info?.itemStatus ?? IML_ITEM_STATUS_DATA_CHANGE
    );
    router.refresh();
  };

  const onPdfDataDeleted = (info?: { itemStatus?: string }) => {
    setHasPdf(false);
    setField(
      "item_status",
      info?.itemStatus ?? IML_ITEM_STATUS_DATA_CHANGE
    );
    router.refresh();
  };

  return (
    <div
      className={
        dataChangeHighlight
          ? "-m-2 space-y-6 rounded-xl border border-red-200 bg-red-50 p-2 sm:p-4"
          : "space-y-6"
      }
    >
      {dataChangeHighlight && (
        <div className="rounded-lg border border-red-300 bg-red-100/80 px-3 py-2 text-sm text-red-900">
          Stav <strong>Změna dat</strong> — tisková data byla změněna. Při uložení formuláře
          tento stav zůstane, dokud ho sami nepřepnete.
        </div>
      )}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Upravit produkt</h1>
          <p className="mt-1 text-gray-600">{form.ig_code || form.ig_short_name || "Produkt"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={withPreservedReturnTo(`/iml/products/${id}`)}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Zpět
          </Link>
          <Link
            href={listBackHref}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            Zpět na výběr
          </Link>
        </div>
      </div>

      <div className="space-y-6">
        <ProductFilesUpload
          productId={parseInt(id, 10)}
          hasImage={hasImage}
          hasPdf={hasPdf}
          isLocked={isLocked}
          onImageChange={() => setHasImage(true)}
          onPdfChange={onPdfDataChanged}
          onImageDelete={() => setHasImage(false)}
          onPdfDelete={onPdfDataDeleted}
        />

        <ProductEmailApprovalsPanel
          productId={parseInt(id, 10)}
          canWrite
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onProductMetaChange={(meta) => {
            if (meta.approval_status != null) {
              setField("approval_status", meta.approval_status);
            }
            if (meta.approval_date != null) {
              setField(
                "approval_date",
                String(meta.approval_date).slice(0, 10)
              );
            }
            if (meta.internal_note != null) {
              setField("internal_note", meta.internal_note);
            }
          }}
        />

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
          )}
          {colorsImportHint && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {colorsImportHint}
            </div>
          )}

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
              href={withPreservedReturnTo(`/iml/products/${id}`)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
            >
              Zrušit
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
