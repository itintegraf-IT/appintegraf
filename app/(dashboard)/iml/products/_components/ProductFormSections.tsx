"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Boxes,
  CircleCheckBig,
  Droplets,
  Layers,
  Package,
  Printer,
} from "lucide-react";
import { Tabs, type TabDef } from "../../_components/Tabs";
import {
  IML_APPROVAL_STATUSES,
  IML_COLOR_COUNT_OPTIONS,
  IML_ITEM_STATUSES,
  IML_LABEL_TYPES,
  IML_PRINT_DATA_VERSIONS,
  IML_PRODUCT_KINDS,
  imlItemStatusLabel,
} from "@/lib/iml-constants";
import { IG_LABEL_TYPE_OPTIONS } from "@/lib/iml/suggest-next-ig-code";
import { formatProductFormatFromMm } from "@/lib/iml/product-format";
import {
  formatDieCutToolCodeForStorage,
  imlToolDisplayCode,
} from "@/lib/iml/product-list-columns";
import { MaterialSelect } from "../../_components/MaterialSelect";
import { MaterialAlternatesField } from "../../_components/MaterialAlternatesField";
import ProductPantoneEditor, {
  type ProductColorRow,
} from "./ProductPantoneEditor";
import { ShapePackagingReadonly } from "./ShapePackagingReadonly";

type DieCutOption = {
  id: number;
  label_shape_code: string;
  die_cut_tool_code: string | null;
  assembly_code: string | null;
  positions_on_sheet: number | null;
  labels_per_sheet: number | null;
  pieces_per_box: number | null;
  pieces_per_pallet: number | null;
  is_active?: boolean;
};

export type ProductFormState = {
  product_kind: string;
  customer_id: string;
  ig_code: string;
  ig_short_name: string;
  client_code: string;
  client_name: string;
  requester: string;
  sku: string;
  die_cut_id: string;
  shape_id: string;
  selected_tool_id: string;
  selected_imposition_id: string;
  label_shape_code: string;
  die_cut_tool_code: string;
  assembly_code: string;
  positions_on_sheet: string;
  labels_per_sheet: string;
  pieces_per_box: string;
  pieces_per_pallet: string;
  boxes_per_pallet: string;
  pallet_weight: string;
  box_type_id: string;
  foil_material_id: string;
  color_material_id: string;
  paper_material_id: string;
  lacquer_material_id: string;
  /** ID náhrad (PAPER), bez primárního. */
  paper_material_alternate_ids: string[];
  /** ID náhrad (FOIL), bez primárního. */
  foil_material_alternate_ids: string[];
  foil_type: string;
  color_coverage: string;
  print_note: string;
  production_notes: string;
  approval_status: string;
  approval_date: string;
  item_status: string;
  format_width_mm: string;
  format_height_mm: string;
  raw_data_width_mm: string;
  raw_data_height_mm: string;
  colors_spec: string;
  color_count: string;
  print_colors_text: string;
  label_type: string;
  ean_code: string;
  has_print_sample: boolean;
  has_print_proof: boolean;
  has_pitstop_check: boolean;
  print_data_version: string;
  stock_quantity: string;
  realization_log: string;
  internal_note: string;
};

export type ProductFormErrors = Partial<Record<keyof ProductFormState, string>>;

export type CustomerOption = { id: number; name: string };
export type FoilOption = { id: number; code: string; name: string; is_active?: boolean };

type Props = {
  form: ProductFormState;
  setField: <K extends keyof ProductFormState>(k: K, v: ProductFormState[K]) => void;
  customers: CustomerOption[];
  /** @deprecated číselník fólií je v katalogu materiálů; ponecháno kvůli kompatibilitě volajících */
  foils?: FoilOption[];
  errors?: ProductFormErrors;
  /**
   * Pole Pantone barev produktu (pro novou záložku "Barvy").
   * Pokud je `undefined`, záložka se skryje (např. import formulář).
   */
  colors?: ProductColorRow[];
  onColorsChange?: (colors: ProductColorRow[]) => void;
};

const inputCls = "w-full rounded-lg border border-gray-300 px-3 py-2";

/**
 * Formulář produktu rozdělený na 4 záložky:
 *   id       – Identifikace (zákazník, kódy, názvy, SKU, zadavatel)
 *   cut      – Výseky a rozměry (kód tvaru, formát, výsek, montáž, pozic, balení)
 *   material – Materiály a tisk (fólie, barevnost, EAN, vzor, poznámky k tisku/výrobě)
 *   print    – Tisková data (stav schválení/položky, verze PDF, log, interní pozn.)
 *
 * Aktivní záložka se synchronizuje s URL parametrem ?tab=id|cut|material|print
 * (sdílitelný odkaz na konkrétní sekci).
 */
export default function ProductFormSections({
  form,
  setField,
  customers,
  errors,
  colors,
  onColorsChange,
}: Props) {
  const err = errors ?? {};
  const [dieCuts, setDieCuts] = useState<DieCutOption[]>([]);
  const [shapes, setShapes] = useState<
    Array<{
      id: number;
      shape_code: string;
      width_mm: string | number;
      height_mm: string | number;
      tool_assignments: Array<{
        priority: string;
        tool: { id: number; tool_code_new: string; tool_code_orig: string };
      }>;
    }>
  >([]);
  const [impositions, setImpositions] = useState<
    Array<{ id: number; imposition_code: string; positions_count: number; tool_id: number }>
  >([]);
  const [igSuggestType, setIgSuggestType] = useState("");
  const [igSuggestBusy, setIgSuggestBusy] = useState(false);
  const [igSuggestHint, setIgSuggestHint] = useState<string | null>(null);
  const formatPreview = formatProductFormatFromMm(
    form.format_width_mm ? parseFloat(form.format_width_mm) : null,
    form.format_height_mm ? parseFloat(form.format_height_mm) : null
  );

  useEffect(() => {
    fetch("/api/iml/die-cuts?include_inactive=1")
      .then((r) => r.json())
      .then((d) =>
        setDieCuts(
          (d.die_cuts ?? []).filter(
            (x: DieCutOption) => x.is_active !== false || String(x.id) === form.die_cut_id
          )
        )
      )
      .catch(() => setDieCuts([]));
  }, [form.die_cut_id]);

  useEffect(() => {
    fetch("/api/iml/shapes")
      .then((r) => r.json())
      .then((d) => setShapes(d.shapes ?? []))
      .catch(() => setShapes([]));
  }, []);

  useEffect(() => {
    if (!form.selected_tool_id) {
      setImpositions([]);
      return;
    }
    fetch(`/api/iml/impositions?tool_id=${form.selected_tool_id}`)
      .then((r) => r.json())
      .then((d) => setImpositions(d.impositions ?? []))
      .catch(() => setImpositions([]));
  }, [form.selected_tool_id]);

  const selectedShape = shapes.find((s) => String(s.id) === form.shape_id) ?? null;
  const shapeTools = selectedShape?.tool_assignments ?? [];

  /** Stejné pravidlo jako server: první montáž nástroje (id asc), pokud chybí výběr. */
  useEffect(() => {
    if (!form.selected_tool_id || form.selected_imposition_id) return;
    if (impositions.length === 0) return;
    const toolId = Number(form.selected_tool_id);
    // Nebrat stale seznam z předchozího nástroje (race po změně tvaru/nástroje).
    if (!impositions.every((i) => i.tool_id === toolId)) return;
    const sorted = [...impositions].sort((a, b) => a.id - b.id);
    const first = sorted[0];
    if (!first) return;
    setField("selected_imposition_id", String(first.id));
    setField("assembly_code", first.imposition_code);
    setField("positions_on_sheet", String(first.positions_count));
    setField("labels_per_sheet", String(first.positions_count));
    // setField z rodiče není stabilní — záměrně mimo deps
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync jen při tool/impositions
  }, [form.selected_tool_id, form.selected_imposition_id, impositions]);

  const applyShape = (idStr: string) => {
    if (!idStr) {
      setImpositions([]);
      setField("shape_id", "");
      setField("selected_tool_id", "");
      setField("selected_imposition_id", "");
      setField("label_shape_code", "");
      setField("die_cut_tool_code", "");
      setField("assembly_code", "");
      setField("positions_on_sheet", "");
      setField("labels_per_sheet", "");
      setField("format_width_mm", "");
      setField("format_height_mm", "");
      return;
    }
    const shape = shapes.find((s) => String(s.id) === idStr);
    if (!shape) {
      setField("shape_id", idStr);
      return;
    }
    setImpositions([]);
    setField("shape_id", String(shape.id));
    setField("label_shape_code", shape.shape_code);
    setField("format_width_mm", String(shape.width_mm));
    setField("format_height_mm", String(shape.height_mm));
    const primary =
      shape.tool_assignments.find((a) => a.priority === "PRIMARY") ??
      shape.tool_assignments[0];
    const alt = shape.tool_assignments.find((a) => a.priority === "ALT_1");
    if (primary) {
      setField("selected_tool_id", String(primary.tool.id));
      setField(
        "die_cut_tool_code",
        formatDieCutToolCodeForStorage(
          imlToolDisplayCode(primary.tool),
          imlToolDisplayCode(alt?.tool)
        ) ?? ""
      );
      setField("selected_imposition_id", "");
      setField("assembly_code", "");
      setField("positions_on_sheet", "");
      setField("labels_per_sheet", "");
    } else {
      setField("selected_tool_id", "");
      setField("die_cut_tool_code", "");
      setField("selected_imposition_id", "");
      setField("assembly_code", "");
      setField("positions_on_sheet", "");
      setField("labels_per_sheet", "");
    }
  };

  const applyTool = (idStr: string) => {
    setImpositions([]);
    setField("selected_tool_id", idStr);
    setField("selected_imposition_id", "");
    setField("assembly_code", "");
    setField("positions_on_sheet", "");
    setField("labels_per_sheet", "");
    const a = shapeTools.find((x) => String(x.tool.id) === idStr);
    const alt = shapeTools.find((x) => x.priority === "ALT_1");
    if (a) {
      setField(
        "die_cut_tool_code",
        formatDieCutToolCodeForStorage(
          imlToolDisplayCode(a.tool),
          imlToolDisplayCode(alt?.tool)
        ) ?? ""
      );
    } else if (!idStr) {
      setField("die_cut_tool_code", "");
    }
  };

  const applyImposition = (idStr: string) => {
    setField("selected_imposition_id", idStr);
    const imp = impositions.find((i) => String(i.id) === idStr);
    if (imp) {
      setField("assembly_code", imp.imposition_code);
      setField("positions_on_sheet", String(imp.positions_count));
      setField("labels_per_sheet", String(imp.positions_count));
    } else {
      setField("assembly_code", "");
      setField("positions_on_sheet", "");
      setField("labels_per_sheet", "");
    }
  };

  const applyDieCut = (idStr: string) => {
    if (!idStr) {
      setField("die_cut_id", "");
      return;
    }
    const dc = dieCuts.find((d) => String(d.id) === idStr);
    if (!dc) {
      setField("die_cut_id", idStr);
      return;
    }
    setField("die_cut_id", String(dc.id));
    if (!form.shape_id) {
      setField("label_shape_code", dc.label_shape_code ?? "");
      setField("die_cut_tool_code", dc.die_cut_tool_code ?? "");
      setField("assembly_code", dc.assembly_code ?? "");
      setField("positions_on_sheet", dc.positions_on_sheet != null ? String(dc.positions_on_sheet) : "");
      setField("labels_per_sheet", dc.labels_per_sheet != null ? String(dc.labels_per_sheet) : "");
      setField("pieces_per_box", dc.pieces_per_box != null ? String(dc.pieces_per_box) : "");
      setField("pieces_per_pallet", dc.pieces_per_pallet != null ? String(dc.pieces_per_pallet) : "");
    }
  };

  const hasShape = !!form.shape_id;
  const hasDieCut = !!form.die_cut_id;
  const roCls = `${inputCls} bg-gray-50 text-gray-700`;
  const legacyApprovalStatus =
    form.approval_status &&
    !(IML_APPROVAL_STATUSES as readonly string[]).includes(form.approval_status)
      ? form.approval_status
      : null;
  const legacyPrintDataVersion =
    form.print_data_version &&
    !(IML_PRINT_DATA_VERSIONS as readonly string[]).includes(form.print_data_version)
      ? form.print_data_version
      : null;

  const tabs: TabDef[] = [
    {
      id: "id",
      label: "Identifikace",
      icon: <CircleCheckBig className="h-4 w-4" />,
      content: (
        <TabShell title="Identifikace" subtitle="Zákazník, interní kódy IG, kódy u klienta a zadavatel">
          <div className="mb-4">
            <span className="mb-2 block text-sm font-medium text-gray-700">Druh produktu</span>
            <div className="flex flex-wrap gap-4">
              {IML_PRODUCT_KINDS.map((kind) => (
                <label key={kind.value} className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="radio"
                    name="product_kind"
                    value={kind.value}
                    checked={form.product_kind === kind.value}
                    onChange={() => setField("product_kind", kind.value)}
                  />
                  {kind.label}
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Zákazník" error={err.customer_id}>
              <select
                value={form.customer_id}
                onChange={(e) => {
                  setField("customer_id", e.target.value);
                  setIgSuggestHint(null);
                }}
                className={inputCls}
              >
                <option value="">— Vyberte —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Typ etikety pro IG kód"
              hint="Ruční výběr pro návrh dalšího kódu (01/02/03). Neukládá se do pole Etiketa na tiskových datech."
            >
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={igSuggestType}
                  onChange={(e) => {
                    setIgSuggestType(e.target.value);
                    setIgSuggestHint(null);
                  }}
                  className={inputCls}
                  disabled={!form.customer_id}
                >
                  <option value="">— Vyberte —</option>
                  {IG_LABEL_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!form.customer_id || !igSuggestType || igSuggestBusy}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  onClick={async () => {
                    if (!form.customer_id || !igSuggestType) return;
                    setIgSuggestBusy(true);
                    setIgSuggestHint(null);
                    try {
                      const sp = new URLSearchParams({
                        customer_id: form.customer_id,
                        label_type: igSuggestType,
                      });
                      const res = await fetch(`/api/iml/products/next-ig-code?${sp}`);
                      const data = (await res.json().catch(() => ({}))) as {
                        enabled?: boolean;
                        suggestedCode?: string;
                        lastCode?: string | null;
                        reason?: string;
                        error?: string;
                      };
                      if (!res.ok) {
                        setIgSuggestHint(data.error ?? "Návrh kódu selhal.");
                        return;
                      }
                      if (!data.enabled || !data.suggestedCode) {
                        setIgSuggestHint(data.reason ?? "Našeptávač není k dispozici.");
                        return;
                      }
                      setField("ig_code", data.suggestedCode);
                      if (!form.client_code.trim()) {
                        setField("client_code", data.suggestedCode);
                      }
                      setIgSuggestHint(
                        data.lastCode
                          ? `Poslední: ${data.lastCode} → návrh: ${data.suggestedCode}`
                          : `Návrh (první v řadě): ${data.suggestedCode}`
                      );
                    } catch {
                      setIgSuggestHint("Chyba při načtení návrhu kódu.");
                    } finally {
                      setIgSuggestBusy(false);
                    }
                  }}
                >
                  {igSuggestBusy ? "Načítám…" : "Navrhnout kód IG"}
                </button>
              </div>
              {igSuggestHint && (
                <p className="mt-1 text-xs text-gray-500">{igSuggestHint}</p>
              )}
            </Field>
            <Field label="Kód IG" error={err.ig_code}>
              <input
                type="text"
                value={form.ig_code}
                onChange={(e) => setField("ig_code", e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Zkrácený název (IG)" error={err.ig_short_name}>
              <input
                type="text"
                value={form.ig_short_name}
                onChange={(e) => setField("ig_short_name", e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Kód u klienta" error={err.client_code}>
              <input
                type="text"
                value={form.client_code}
                onChange={(e) => setField("client_code", e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Název u klienta" error={err.client_name}>
              <input
                type="text"
                value={form.client_name}
                onChange={(e) => setField("client_name", e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Zadavatel" error={err.requester}>
              <input
                type="text"
                value={form.requester}
                onChange={(e) => setField("requester", e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="SKU" span={2} error={err.sku}>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setField("sku", e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>
        </TabShell>
      ),
    },
    {
      id: "cut",
      label: "Výseky",
      icon: <Layers className="h-4 w-4" />,
      content: (
        <TabShell
          title="Výseky a rozměry"
          subtitle="Nový model: tvar → nástroj → montáž (číselníky). Legacy výsek zůstává jako bridge."
        >
          <div className="mb-4 space-y-4">
            <Field
              label="Tvar etikety"
              error={err.label_shape_code}
              hint="Šířka × výška se doplní automaticky. Správa: IML → Tvary."
            >
              <div className="flex flex-wrap gap-2">
                <select
                  value={form.shape_id}
                  onChange={(e) => applyShape(e.target.value)}
                  className={`${inputCls} flex-1`}
                >
                  <option value="">— Vyberte tvar —</option>
                  {shapes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shape_code} ({Number(s.width_mm)}×{Number(s.height_mm)} mm)
                    </option>
                  ))}
                </select>
                <Link
                  href="/iml/shapes"
                  className="inline-flex items-center rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  Tvary
                </Link>
              </div>
            </Field>
            {hasShape && (
              <>
                <Field label="Nástroj (PRIMARY / ALT)">
                  <select
                    value={form.selected_tool_id}
                    onChange={(e) => applyTool(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">— Vyberte nástroj —</option>
                    {shapeTools.map((a) => (
                      <option key={a.tool.id} value={a.tool.id}>
                        {a.priority}: {a.tool.tool_code_new} ({a.tool.tool_code_orig})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Montáž / muster">
                  <select
                    value={form.selected_imposition_id}
                    onChange={(e) => applyImposition(e.target.value)}
                    className={inputCls}
                    disabled={!form.selected_tool_id}
                  >
                    <option value="">— Vyberte montáž —</option>
                    {impositions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.imposition_code} ({i.positions_count} užitků)
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field
              label="Legacy výsek (volitelné)"
              hint="Dočasný bridge na starý katalog. Preferujte tvar výše."
            >
              <select
                value={form.die_cut_id}
                onChange={(e) => applyDieCut(e.target.value)}
                className={inputCls}
              >
                <option value="">— bez legacy výseku —</option>
                {dieCuts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label_shape_code}
                    {d.die_cut_tool_code ? ` — ${d.die_cut_tool_code}` : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kód tvaru etikety">
              <input type="text" readOnly value={form.label_shape_code} className={roCls} />
            </Field>
            <Field label="Rozměr (mm)">
              <input
                type="text"
                readOnly
                value={
                  form.format_width_mm && form.format_height_mm
                    ? `${form.format_width_mm} × ${form.format_height_mm}`
                    : ""
                }
                className={roCls}
              />
            </Field>
            <Field label="Kód výsekového nástroje">
              <input type="text" readOnly value={form.die_cut_tool_code} className={roCls} />
            </Field>
            <Field label="Kód montáže">
              <input type="text" readOnly value={form.assembly_code} className={roCls} />
            </Field>
            <Field label="Pozic na archu">
              <input type="text" readOnly value={form.positions_on_sheet} className={roCls} />
            </Field>
            <Field
              label="Počet etiket na tiskový arch (TA)"
              hint="Potřebné pro výpočet spotřeby barvy v reportu (viz tab Barvy)."
            >
              <input type="text" readOnly value={form.labels_per_sheet} className={roCls} />
            </Field>
            {!hasShape && (
              <>
                <Field label="Kusů v krabici" hint="Balicí předpis (expedice) — bez tvaru. S tvarem viz záložka Balení.">
                  <input
                    type="text"
                    value={form.pieces_per_box}
                    onChange={(e) => setField("pieces_per_box", e.target.value)}
                    className={hasDieCut ? roCls : inputCls}
                    readOnly={hasDieCut}
                  />
                </Field>
                <Field label="Kusů na paletě">
                  <input
                    type="text"
                    value={form.pieces_per_pallet}
                    onChange={(e) => setField("pieces_per_pallet", e.target.value)}
                    className={hasDieCut ? roCls : inputCls}
                    readOnly={hasDieCut}
                  />
                </Field>
                <Field label="Krabic na paletě">
                  <input
                    type="text"
                    value={form.boxes_per_pallet}
                    onChange={(e) => setField("boxes_per_pallet", e.target.value)}
                    className={inputCls}
                  />
                </Field>
                <Field label="Hmotnost palety (kg)">
                  <input
                    type="text"
                    value={form.pallet_weight}
                    onChange={(e) => setField("pallet_weight", e.target.value)}
                    className={inputCls}
                  />
                </Field>
              </>
            )}
          </div>
          {hasShape && (
            <p className="mt-3 text-xs text-gray-500">
              Materiálová a balicí matice tvaru je na záložce{" "}
              <span className="font-medium text-gray-700">Balení</span>.
            </p>
          )}
        </TabShell>
      ),
    },
    {
      id: "pack",
      label: "Balení",
      icon: <Package className="h-4 w-4" />,
      content: (
        <TabShell
          title="Balení"
          subtitle="Materiálová a balicí matice je vázaná na tvar etikety — u produktu jen ke zobrazení."
        >
          {hasShape ? (
            <ShapePackagingReadonly
              shapeId={form.shape_id}
              highlightCodes={[form.foil_type, form.color_coverage].filter(Boolean)}
            />
          ) : (
            <p className="text-sm text-gray-500">
              Nejdřív vyberte tvar na záložce Výseky. Matice (materiál, hmotnost, ks/krabice, ks/paleta,
              typ krabice) se zobrazí podle zvoleného tvaru.
            </p>
          )}
        </TabShell>
      ),
    },
    {
      id: "material",
      label: "Materiály",
      icon: <Boxes className="h-4 w-4" />,
      content: (
        <TabShell title="Materiály" subtitle="Výběr z katalogu materiálů (papír, fólie, barevnost, lak) a poznámky">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <MaterialSelect
                category="PAPER"
                label="Papír (primární)"
                value={form.paper_material_id}
                onChange={(mid) => setField("paper_material_id", mid)}
              />
              {err.paper_material_id && (
                <p className="mt-1 text-xs text-red-600">{err.paper_material_id}</p>
              )}
              <MaterialAlternatesField
                category="PAPER"
                primaryId={form.paper_material_id}
                value={form.paper_material_alternate_ids}
                onChange={(ids) => setField("paper_material_alternate_ids", ids)}
              />
            </div>
            <div>
              <MaterialSelect
                category="FOIL"
                label="Druh fólie (primární)"
                value={form.foil_material_id}
                onChange={(mid, label) => {
                  setField("foil_material_id", mid);
                  if (label) setField("foil_type", label);
                }}
              />
              {err.foil_material_id && (
                <p className="mt-1 text-xs text-red-600">{err.foil_material_id}</p>
              )}
              <p className="mt-1 text-xs text-gray-400">Číselník v katalogu materiálů › Fólie.</p>
              <MaterialAlternatesField
                category="FOIL"
                primaryId={form.foil_material_id}
                value={form.foil_material_alternate_ids}
                onChange={(ids) => setField("foil_material_alternate_ids", ids)}
              />
            </div>
            <div>
              <MaterialSelect
                category="COLOR"
                label="Barevnost (katalog)"
                value={form.color_material_id}
                onChange={(mid, label) => {
                  setField("color_material_id", mid);
                  if (label) setField("color_coverage", label);
                }}
                coverageValue={form.color_coverage}
                onCoverageChange={(v) => setField("color_coverage", v)}
                coverageLabel="Poznámka / % pokrytí (volitelné)"
              />
              {err.color_material_id && (
                <p className="mt-1 text-xs text-red-600">{err.color_material_id}</p>
              )}
            </div>
            <div>
              <MaterialSelect
                category="LACQUER"
                label="Lak"
                value={form.lacquer_material_id}
                onChange={(mid) => setField("lacquer_material_id", mid)}
              />
              {err.lacquer_material_id && (
                <p className="mt-1 text-xs text-red-600">{err.lacquer_material_id}</p>
              )}
            </div>
            <Field label="Poznámka k tisku" span={2} error={err.print_note}>
              <textarea
                value={form.print_note}
                onChange={(e) => setField("print_note", e.target.value)}
                rows={2}
                className={inputCls}
              />
            </Field>
            <Field label="Výrobní poznámky" span={2} error={err.production_notes}>
              <textarea
                value={form.production_notes}
                onChange={(e) => setField("production_notes", e.target.value)}
                rows={2}
                className={inputCls}
              />
            </Field>
          </div>
        </TabShell>
      ),
    },
    ...(colors !== undefined && onColorsChange
      ? [
          {
            id: "colors",
            label: "Barvy",
            icon: <Droplets className="h-4 w-4" />,
            content: (
              <TabShell
                title="Barvy"
                subtitle="Pantone barvy s pokrytím v %"
              >
                <ProductPantoneEditor
                  colors={colors}
                  onChange={onColorsChange}
                  labelsPerSheet={
                    form.labels_per_sheet ? parseInt(form.labels_per_sheet, 10) : null
                  }
                />
              </TabShell>
            ),
          } as TabDef,
        ]
      : []),
    {
      id: "print",
      label: "Tisková data",
      icon: <Printer className="h-4 w-4" />,
      content: (
        <TabShell title="Tisková data a stavy" subtitle="Schvalování, rozměry, parametry tisku, EAN, vzorky a poznámky">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Stav schválení" error={err.approval_status}>
              <select
                value={form.approval_status}
                onChange={(e) => setField("approval_status", e.target.value)}
                className={inputCls}
              >
                <option value="">— Vyberte —</option>
                {IML_APPROVAL_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
                {legacyApprovalStatus && (
                  <option value={legacyApprovalStatus}>{legacyApprovalStatus}</option>
                )}
              </select>
            </Field>
            <Field label="Datum schválení" error={err.approval_date}>
              <input
                type="date"
                value={form.approval_date}
                onChange={(e) => setField("approval_date", e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Stav položky" error={err.item_status}>
              <select
                value={form.item_status}
                onChange={(e) => setField("item_status", e.target.value)}
                className={inputCls}
              >
                <option value="">— bez stavu —</option>
                {IML_ITEM_STATUSES.map((s) => (
                  <option key={s} value={s}>{imlItemStatusLabel(s)}</option>
                ))}
              </select>
            </Field>
            <Field label="Verze tiskových dat" error={err.print_data_version}>
              <select
                value={form.print_data_version}
                onChange={(e) => setField("print_data_version", e.target.value)}
                className={inputCls}
              >
                <option value="">— Vyberte —</option>
                {IML_PRINT_DATA_VERSIONS.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
                {legacyPrintDataVersion && (
                  <option value={legacyPrintDataVersion}>{legacyPrintDataVersion}</option>
                )}
              </select>
            </Field>
            <Field
              label="Formát"
              error={err.format_width_mm || err.format_height_mm}
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={form.format_width_mm}
                    onChange={(e) => setField("format_width_mm", e.target.value)}
                    className="w-24 rounded-lg border border-gray-300 px-3 py-2"
                    placeholder="š"
                    aria-label="Šířka v mm"
                  />
                  <span className="text-sm text-gray-500">mm</span>
                </div>
                <span className="text-gray-400">×</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={form.format_height_mm}
                    onChange={(e) => setField("format_height_mm", e.target.value)}
                    className="w-24 rounded-lg border border-gray-300 px-3 py-2"
                    placeholder="v"
                    aria-label="Výška v mm"
                  />
                  <span className="text-sm text-gray-500">mm</span>
                </div>
              </div>
              {formatPreview && (
                <p className="mt-1.5 text-xs text-gray-500">
                  Náhled: <span className="font-medium text-gray-700">{formatPreview}</span>
                </p>
              )}
            </Field>
            <Field label="Počet barev" error={err.color_count} hint="Informativní pro tiskárnu">
              <select
                value={form.color_count}
                onChange={(e) => setField("color_count", e.target.value)}
                className={inputCls}
              >
                <option value="">— Vyberte —</option>
                {IML_COLOR_COUNT_OPTIONS.map((n) => (
                  <option key={n} value={String(n)}>{n}</option>
                ))}
              </select>
            </Field>
            <Field label="Etiketa" error={err.label_type}>
              <select
                value={form.label_type}
                onChange={(e) => setField("label_type", e.target.value)}
                className={inputCls}
              >
                <option value="">— Vyberte —</option>
                {IML_LABEL_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Barvy (souhrn pro tiskárnu)" span={2} error={err.print_colors_text} hint="Volný text, např. CMYK PA365 PA 276. Výpočet spotřeby zůstává na záložce Barvy.">
              <input
                type="text"
                value={form.print_colors_text}
                onChange={(e) => setField("print_colors_text", e.target.value)}
                className={inputCls}
                placeholder="CMYK PA365 PA 276"
              />
            </Field>
            <Field label="EAN kód" error={err.ean_code}>
              <input
                type="text"
                value={form.ean_code}
                onChange={(e) => setField("ean_code", e.target.value)}
                className={inputCls}
              />
            </Field>
            <div className="flex flex-col gap-3 sm:pt-7">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="has_print_sample"
                  checked={form.has_print_sample}
                  onChange={(e) => setField("has_print_sample", e.target.checked)}
                  className="rounded border-gray-300"
                />
                <label htmlFor="has_print_sample" className="text-sm font-medium text-gray-700">
                  Máme vzor min. tisku
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="has_print_proof"
                  checked={form.has_print_proof}
                  onChange={(e) => setField("has_print_proof", e.target.checked)}
                  className="rounded border-gray-300"
                />
                <label htmlFor="has_print_proof" className="text-sm font-medium text-gray-700">
                  Máme nátisk
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="has_pitstop_check"
                  checked={form.has_pitstop_check}
                  onChange={(e) => setField("has_pitstop_check", e.target.checked)}
                  className="rounded border-gray-300"
                />
                <label htmlFor="has_pitstop_check" className="text-sm font-medium text-gray-700">
                  Kontrola PitStop
                </label>
              </div>
            </div>
            <Field label="LOG realizací" span={2} error={err.realization_log}>
              <textarea
                value={form.realization_log}
                onChange={(e) => setField("realization_log", e.target.value)}
                rows={2}
                className={inputCls}
              />
            </Field>
            <Field label="Interní poznámka" span={2} error={err.internal_note}>
              <textarea
                value={form.internal_note}
                onChange={(e) => setField("internal_note", e.target.value)}
                rows={2}
                className={inputCls}
              />
            </Field>
          </div>
        </TabShell>
      ),
    },
  ];

  return <Tabs tabs={tabs} urlParam="tab" storageKey="productForm" />;
}

function TabShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="mb-4 border-b border-gray-100 pb-3">
        <h3 className="text-base font-semibold text-gray-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

function Field({
  label,
  span = 1,
  children,
  error,
  hint,
}: {
  label: string;
  span?: 1 | 2;
  children: React.ReactNode;
  error?: string;
  hint?: string;
}) {
  return (
    <div className={span === 2 ? "sm:col-span-2" : ""}>
      <label className="mb-1 block text-sm font-medium text-gray-700">{label}</label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-gray-400">{hint}</p>
      ) : null}
    </div>
  );
}

export const emptyProductForm: ProductFormState = {
  product_kind: "iml",
  customer_id: "",
  ig_code: "",
  ig_short_name: "",
  client_code: "",
  client_name: "",
  requester: "",
  sku: "",
  die_cut_id: "",
  shape_id: "",
  selected_tool_id: "",
  selected_imposition_id: "",
  label_shape_code: "",
  die_cut_tool_code: "",
  assembly_code: "",
  positions_on_sheet: "",
  labels_per_sheet: "",
  pieces_per_box: "",
  pieces_per_pallet: "",
  boxes_per_pallet: "",
  pallet_weight: "",
  box_type_id: "",
  foil_material_id: "",
  color_material_id: "",
  paper_material_id: "",
  lacquer_material_id: "",
  paper_material_alternate_ids: [],
  foil_material_alternate_ids: [],
  foil_type: "",
  color_coverage: "",
  print_note: "",
  production_notes: "",
  approval_status: "",
  approval_date: "",
  item_status: "aktivní",
  format_width_mm: "",
  format_height_mm: "",
  raw_data_width_mm: "",
  raw_data_height_mm: "",
  colors_spec: "",
  color_count: "",
  print_colors_text: "",
  label_type: "",
  ean_code: "",
  has_print_sample: false,
  has_print_proof: false,
  has_pitstop_check: false,
  print_data_version: "",
  stock_quantity: "",
  realization_log: "",
  internal_note: "",
};
