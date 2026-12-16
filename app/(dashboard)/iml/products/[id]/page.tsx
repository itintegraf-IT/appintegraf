import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { hasModuleAccess } from "@/lib/auth-utils";
import { getImlProductEditAccess } from "@/lib/iml/product-sample-flags-access";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { ProductSampleFlagsEditor } from "../_components/ProductSampleFlagsEditor";
import {
  Boxes,
  CircleCheckBig,
  Droplets,
  Layers,
  Lock,
  Package,
  Printer,
} from "lucide-react";
import ProductDetailView, {
  type ProductDetailSection,
} from "../_components/ProductDetailView";
import ProductImagePreview from "../_components/ProductImagePreview";
import ProductPdfHistory from "../_components/ProductPdfHistory";
import ProductAuditTrail from "../_components/ProductAuditTrail";
import { ProductArchiveBanner } from "../_components/ProductArchiveBanner";
import { ShapePackagingReadonly } from "../_components/ShapePackagingReadonly";
import { LockedPdfDownload } from "../_components/LockedPdfDownload";
import { ProductEmailApprovalsPanel } from "../_components/ProductEmailApprovalsPanel";
import { consumptionKg } from "@/lib/iml-color-consumption";
import { imlProductHasPdfInFilesTable } from "@/lib/iml-product-pdf-flag";
import { productMaterialIncludes } from "@/lib/iml/product-materials";
import {
  IML_ITEM_STATUS_DATA_CHANGE,
  imlLabelTypeLabel,
  imlProductKindLabel,
} from "@/lib/iml-constants";
import { formatProductFormatFromMm } from "@/lib/iml/product-format";
import {
  formatDieCutToolListCellFromProduct,
} from "@/lib/iml/product-list-columns";
import { formatPrintColorsSummaryForDisplay } from "@/lib/iml-print-colors-summary";
import { normalizePantoneCode, resolvePantoneSwatchHex } from "@/lib/iml-pantone";

export default async function ImlProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const userId = parseInt(session.user.id, 10);
  const { canRead, canWrite, canEditSampleFlagsOnly } =
    await getImlProductEditAccess(userId);
  const canAdmin = await hasModuleAccess(userId, "iml", "admin");

  if (!canRead) redirect("/iml");

  const id = parseInt((await params).id, 10);
  if (isNaN(id)) notFound();

  const [product, hasFileTablePdf] = await Promise.all([
    prisma.iml_products.findUnique({
      where: { id },
      include: {
        iml_customers: { select: { id: true, name: true } },
        iml_foils: { select: { id: true, code: true, name: true } },
        iml_shape_catalog: {
          select: {
            tool_assignments: {
              where: { priority: "ALT_1" },
              take: 1,
              select: {
                tool: { select: { tool_code_orig: true, tool_code_new: true } },
              },
            },
          },
        },
        ...productMaterialIncludes,
        iml_product_colors: {
          include: {
            iml_pantone_colors: {
              select: { id: true, code: true, name: true, hex: true },
            },
          },
          orderBy: [{ sort_order: "asc" }, { id: "asc" }],
        },
      },
    }),
    imlProductHasPdfInFilesTable(id),
  ]);

  if (!product) notFound();

  const codesNeedingHex = Array.from(
    new Set(
      product.iml_product_colors
        .map((c) => ({
          code: c.iml_pantone_colors?.code?.trim() ?? "",
          hex: c.iml_pantone_colors?.hex ?? null,
        }))
        .filter((c) => c.code && !resolvePantoneSwatchHex(c.code, c.hex))
        .map((c) => c.code)
    )
  );
  const hexByCode = new Map<string, string>();
  if (codesNeedingHex.length > 0) {
    const mats = await prisma.materials.findMany({
      where: {
        category_code: "COLOR",
        code: { in: codesNeedingHex },
        hex_color: { not: null },
      },
      select: { code: true, hex_color: true },
    });
    for (const m of mats) {
      if (!m.code || !m.hex_color) continue;
      hexByCode.set(normalizePantoneCode(m.code), m.hex_color);
      hexByCode.set(m.code.trim(), m.hex_color);
    }
  }

  const fmt = (v: unknown) => (v != null && v !== "" ? String(v) : "-");
  const fmtNum = (v: unknown) => (v != null ? String(v) : "-");
  const fmtDate = (v: unknown) => {
    if (v == null || v === "") return "-";
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("cs-CZ");
  };
  const formatDisplay =
    formatProductFormatFromMm(
      product.format_width_mm != null ? Number(product.format_width_mm) : null,
      product.format_height_mm != null ? Number(product.format_height_mm) : null
    ) ?? fmt(product.product_format);
  const materialLabel = (m: { id: number; name: string; code: string | null } | null) => {
    if (!m) return null;
    const label = m.code ? `${m.name} (${m.code})` : m.name;
    return (
      <Link href={`/materialy/${m.id}`} className="text-red-600 hover:underline">
        {label}
      </Link>
    );
  };

  const foilDisplay =
    materialLabel(product.foil_material) ??
    (product.iml_foils ? `${product.iml_foils.code} — ${product.iml_foils.name}` : fmt(product.foil_type));

  const hasImage = !!(product.image_data && product.image_data.length > 0);
  const hasLegacyPdf =
    !!(product.pdf_data && product.pdf_data.length > 0) || !!product.pdf_archive_path;
  const hasPdf = hasLegacyPdf || hasFileTablePdf;

  const sections: ProductDetailSection[] = [
    {
      id: "id",
      label: "Identifikace",
      icon: <CircleCheckBig className="h-4 w-4" />,
      content: (
        <div>
          {(hasImage || hasPdf) && (
            <div className="mb-4 md:float-right md:ml-6 md:mb-2 md:w-60">
              <ProductImagePreview
                productId={product.id}
                hasImage={hasImage}
                hasPdf={hasPdf}
                isLocked={!!product.is_locked}
                className="h-60 w-full md:w-60"
                cacheBust={product.updated_at}
              />
              <p className="mt-1 text-center text-xs text-gray-400">
                Kliknutím zvětšit
                {hasImage ? " · softproof" : hasPdf ? " · detail z PDF" : ""}
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoField
              label="Druh produktu"
              value={imlProductKindLabel(product.product_kind as string | null)}
            />
            <InfoField label="Kód IG" value={fmt(product.ig_code)} />
            <InfoField label="Zkrácený název" value={fmt(product.ig_short_name)} />
            <InfoField label="Kód u klienta" value={fmt(product.client_code)} />
            <InfoField label="Název u klienta" value={fmt(product.client_name)} />
            <InfoField label="Zákazník" value={product.iml_customers?.name ?? "-"} />
            <InfoField label="Zadavatel" value={fmt(product.requester)} />
            <InfoField label="SKU" value={fmt(product.sku)} mono />
          </div>
          <div className="clear-both" />
        </div>
      ),
    },
    {
      id: "cut",
      label: "Výseky",
      icon: <Layers className="h-4 w-4" />,
      content: (
        <div className="grid gap-4 sm:grid-cols-2">
          <InfoField label="Kód tvaru etikety" value={fmt(product.label_shape_code)} />
          <InfoField
            label="Kód výsekového nástroje"
            value={formatDieCutToolListCellFromProduct({
              die_cut_tool_code: product.die_cut_tool_code,
              iml_shape_catalog: product.iml_shape_catalog,
            })}
          />
          <InfoField label="Kód montáže" value={fmt(product.assembly_code)} />
          <InfoField label="Pozic na archu" value={fmtNum(product.positions_on_sheet)} />
          <InfoField label="Etiket na TA" value={fmtNum(product.labels_per_sheet)} />
          {product.shape_id == null && (
            <>
              <InfoField label="Kusů v krabici" value={fmtNum(product.pieces_per_box)} />
              <InfoField label="Kusů na paletě" value={fmtNum(product.pieces_per_pallet)} />
            </>
          )}
          {product.shape_id != null && (
            <p className="sm:col-span-2 text-sm text-gray-500">
              Balicí matice tvaru je na záložce Balení.
            </p>
          )}
          {product.die_cut_id != null && (
            <p className="sm:col-span-2 text-sm text-gray-500">
              Navázáno na katalog výseků (ID {product.die_cut_id}).{" "}
              <a href="/iml/die-cuts" className="text-red-600 hover:underline">
                Správa výseků
              </a>
            </p>
          )}
        </div>
      ),
    },
    {
      id: "pack",
      label: "Balení",
      icon: <Package className="h-4 w-4" />,
      content:
        product.shape_id != null ? (
          <ShapePackagingReadonly
            shapeId={String(product.shape_id)}
            highlightCodes={[
              product.foil_type,
              product.color_coverage,
              product.foil_material?.code,
              product.foil_material?.name,
              product.paper_material?.code,
              product.paper_material?.name,
            ].filter((x): x is string => !!x)}
          />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-gray-500">
              Produkt nemá přiřazený tvar. Balicí matice se zobrazí po výběru tvaru.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <InfoField label="Kusů v krabici" value={fmtNum(product.pieces_per_box)} />
              <InfoField label="Kusů na paletě" value={fmtNum(product.pieces_per_pallet)} />
            </div>
          </div>
        ),
    },
    {
      id: "material",
      label: "Materiály",
      icon: <Boxes className="h-4 w-4" />,
      content: (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-sm text-gray-500">Papír (primární)</p>
            <p className="font-medium">{materialLabel(product.paper_material) ?? "-"}</p>
            {(() => {
              const alts = product.iml_product_material_alternates.filter(
                (a) => a.category_code === "PAPER"
              );
              if (alts.length === 0) return null;
              return (
                <div className="mt-2">
                  <p className="text-xs text-gray-500">Náhrady</p>
                  <ul className="mt-1 list-inside list-disc text-sm font-medium text-gray-800">
                    {alts.map((a) => (
                      <li key={a.id}>{materialLabel(a.materials) ?? `#${a.material_id}`}</li>
                    ))}
                  </ul>
                </div>
              );
            })()}
          </div>
          <div>
            <p className="text-sm text-gray-500">Druh fólie (primární)</p>
            <p className="font-medium">{foilDisplay}</p>
            {(() => {
              const alts = product.iml_product_material_alternates.filter(
                (a) => a.category_code === "FOIL"
              );
              if (alts.length === 0) return null;
              return (
                <div className="mt-2">
                  <p className="text-xs text-gray-500">Náhrady</p>
                  <ul className="mt-1 list-inside list-disc text-sm font-medium text-gray-800">
                    {alts.map((a) => (
                      <li key={a.id}>{materialLabel(a.materials) ?? `#${a.material_id}`}</li>
                    ))}
                  </ul>
                </div>
              );
            })()}
          </div>
          <div>
            <p className="text-sm text-gray-500">Barevnost / pokrytí</p>
            <p className="font-medium">
              {materialLabel(product.color_material) ?? fmt(product.color_coverage)}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-500">Lak</p>
            <p className="font-medium">{materialLabel(product.lacquer_material) ?? "-"}</p>
          </div>
          {product.print_note && (
            <InfoField label="Poznámka k tisku" value={product.print_note} span={2} pre />
          )}
          {product.production_notes && (
            <InfoField label="Výrobní poznámky" value={product.production_notes} span={2} pre />
          )}
        </div>
      ),
    },
    {
      id: "colors",
      label: "Barvy",
      icon: <Droplets className="h-4 w-4" />,
      content: (
        <div className="space-y-4">
          {product.iml_product_colors.length > 0 ? (
            <ProductColorsTable
              colors={product.iml_product_colors.map((c) => {
                const code = c.iml_pantone_colors?.code ?? "";
                const dbHex = c.iml_pantone_colors?.hex ?? null;
                const fromMaterials =
                  hexByCode.get(normalizePantoneCode(code)) ?? hexByCode.get(code.trim()) ?? null;
                return {
                  code,
                  name: c.iml_pantone_colors?.name ?? null,
                  hex: dbHex ?? fromMaterials,
                  coverage_pct: Number(c.coverage_pct),
                };
              })}
              labelsPerSheet={product.labels_per_sheet ?? null}
            />
          ) : (
            <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-sm text-gray-500">
              Zatím nejsou přiřazeny žádné Pantone barvy.
              {canWrite && (
                <>
                  {" "}
                  <a
                    href={`/iml/products/${product.id}/edit?tab=colors`}
                    className="font-medium text-red-700 underline hover:text-red-800"
                  >
                    Přidat barvy
                  </a>
                  .
                </>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "print",
      label: "Tisková data",
      icon: <Printer className="h-4 w-4" />,
      content: (
        <div className="space-y-6">
          {product.item_status === IML_ITEM_STATUS_DATA_CHANGE && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              Stav <strong>Změna dat</strong> — tisková data (PDF) byla změněna, smazána nebo
              nahrazena. Produkt se chová jako neaktivní, dokud stav nepřenastavíte.
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoField label="Stav schválení" value={fmt(product.approval_status)} />
            <InfoField label="Datum schválení" value={fmtDate(product.approval_date)} />
            <InfoField
              label="Stav položky"
              value={product.item_status?.trim() ? fmt(product.item_status) : "bez stavu"}
            />
            <InfoField label="Verze tiskových dat" value={fmt(product.print_data_version)} />
            <InfoField label="Formát" value={formatDisplay} />
            <InfoField label="Počet barev" value={fmtNum(product.color_count)} />
            <InfoField label="Etiketa" value={imlLabelTypeLabel(product.label_type) || "-"} />
            {product.print_colors_text && (
              <InfoField
                label="Barvy (souhrn)"
                value={formatPrintColorsSummaryForDisplay(product.print_colors_text)}
                span={2}
              />
            )}
            <InfoField label="EAN kód" value={fmt(product.ean_code)} mono />
            {canEditSampleFlagsOnly ? (
              <div className="sm:col-span-2">
                <ProductSampleFlagsEditor
                  productId={product.id}
                  hasPrintSample={!!product.has_print_sample}
                  hasPrintProof={!!product.has_print_proof}
                />
              </div>
            ) : (
              <>
                <InfoField
                  label="Vzor min. tisku"
                  value={product.has_print_sample ? "Ano" : "Ne"}
                />
                <InfoField
                  label="Nátisk"
                  value={product.has_print_proof ? "Ano" : "Ne"}
                />
              </>
            )}
            <InfoField
              label="Kontrola PitStop"
              value={product.has_pitstop_check ? "Ano" : "Ne"}
            />
            <InfoField label="Naposledy editoval" value={fmt(product.last_edited_by)} />
            {product.realization_log && (
              <InfoField label="LOG realizací" value={product.realization_log} span={2} pre />
            )}
            {product.internal_note && (
              <InfoField label="Interní poznámka" value={product.internal_note} span={2} pre />
            )}
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-gray-700">
              Aktuální tisková data
            </h4>
            {hasPdf ? (
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="w-full max-w-[240px] shrink-0">
                  <ProductImagePreview
                    productId={product.id}
                    hasImage={hasImage}
                    hasPdf={hasPdf}
                    isLocked={!!product.is_locked}
                    className="h-60 w-full"
                    cacheBust={product.updated_at}
                  />
                  <p className="mt-1 text-center text-xs text-gray-400">
                    Kliknutím zvětšit
                    {hasImage ? " · softproof" : " · detail z PDF"}
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <LockedPdfDownload
                    productId={product.id}
                    isLocked={!!product.is_locked}
                    download
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                  >
                    Stáhnout aktuální PDF
                  </LockedPdfDownload>
                  <LockedPdfDownload
                    productId={product.id}
                    isLocked={!!product.is_locked}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Otevřít v novém okně
                  </LockedPdfDownload>
                </div>
              </div>
            ) : (
              <div className="mb-6 rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
                Žádné aktuální PDF. Nahrát lze v editaci produktu.
              </div>
            )}
            <h4 className="mb-2 text-sm font-semibold text-gray-700">
              Historie verzí PDF
            </h4>
            <ProductPdfHistory
              productId={product.id}
              canWrite={canWrite}
              isLocked={!!product.is_locked}
            />
            <div className="mt-6">
              <ProductEmailApprovalsPanel
                productId={product.id}
                canWrite={canWrite}
                currentUserId={userId}
                isAdmin={canAdmin}
              />
            </div>
            <ProductAuditTrail productId={product.id} />
          </div>
        </div>
      ),
    },
  ];

  const title =
    product.client_name ?? product.ig_short_name ?? product.ig_code ?? `Produkt #${id}`;
  const subtitle = (
    <span className="inline-flex flex-wrap items-center gap-2">
      {product.ig_code && <span className="font-mono">{product.ig_code}</span>}
      {product.iml_customers && <span>• {product.iml_customers.name}</span>}
      {product.is_locked ? (
        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
          <Lock className="h-3 w-3" />
          V úpravě grafikem
        </span>
      ) : null}
    </span>
  );

  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">Načítání…</div>}>
      <>
        {product.archived_at && (
          <ProductArchiveBanner
            productId={product.id}
            archivedAt={product.archived_at}
            canAdmin={canAdmin}
          />
        )}
        <ProductDetailView
          title={title}
          subtitle={subtitle}
          productId={product.id}
          canWrite={canWrite}
          hasPdf={hasPdf}
          isLocked={!!product.is_locked}
          dataChangeHighlight={product.item_status === IML_ITEM_STATUS_DATA_CHANGE}
          sections={sections}
        />
      </>
    </Suspense>
  );
}

/**
 * Server-side (read-only) přehled Pantone barev produktu.
 * Zobrazuje kód, název, % pokrytí a orientační spotřebu pro referenční náklad.
 */
function ProductColorsTable({
  colors,
  labelsPerSheet,
}: {
  colors: Array<{
    code: string;
    name: string | null;
    hex: string | null;
    coverage_pct: number;
  }>;
  labelsPerSheet: number | null;
}) {
  const REF = 10_000;
  const totalCoverage = colors.reduce((s, c) => s + (Number.isFinite(c.coverage_pct) ? c.coverage_pct : 0), 0);
  return (
    <div className="space-y-3">
      {!labelsPerSheet && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Chybí <strong>Počet etiket na tiskový arch</strong> (tab Výseky) – doplňte pro výpočet spotřeby.
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2 font-medium w-10"></th>
              <th className="px-3 py-2 font-medium">Pantone</th>
              <th className="px-3 py-2 font-medium">Název</th>
              <th className="px-3 py-2 font-medium text-right">Pokrytí %</th>
              <th className="px-3 py-2 font-medium text-right">
                Spotřeba @ {REF.toLocaleString("cs-CZ")} ks
              </th>
            </tr>
          </thead>
          <tbody>
            {colors.map((c, i) => {
              const kg = consumptionKg(REF, labelsPerSheet, c.coverage_pct);
              const swatchHex = resolvePantoneSwatchHex(c.code, c.hex);
              return (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2">
                    {swatchHex ? (
                      <span
                        className="inline-block h-5 w-5 rounded border border-gray-300"
                        style={{ backgroundColor: swatchHex }}
                        title={swatchHex}
                      />
                    ) : (
                      <span
                        className="inline-block h-5 w-5 rounded border border-dashed border-gray-300"
                        title="Barva není v číselníku (chybí hex)"
                      />
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono">{c.code}</td>
                  <td className="px-3 py-2">{c.name ?? "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {c.coverage_pct.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {kg != null ? (
                      <span className="font-medium">{kg.toFixed(4)} kg</span>
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-gray-50 text-xs text-gray-600">
            <tr>
              <td className="px-3 py-2" colSpan={3}>
                Součet pokrytí
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {totalCoverage.toFixed(2)} %
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function InfoField({
  label,
  value,
  span = 1,
  mono = false,
  pre = false,
}: {
  label: string;
  value: string;
  span?: 1 | 2;
  mono?: boolean;
  pre?: boolean;
}) {
  return (
    <div className={span === 2 ? "sm:col-span-2" : ""}>
      <p className="text-sm text-gray-500">{label}</p>
      <p
        className={
          (mono ? "font-mono " : "font-medium ") +
          (pre ? "whitespace-pre-wrap" : "")
        }
      >
        {value}
      </p>
    </div>
  );
}
