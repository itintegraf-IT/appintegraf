/** Flat export montáží — 1 řádek = 1 užitek tvaru (nebo hlavička bez shapes). */

export const IMPOSITION_EXPORT_HEADERS = [
  "imposition_code",
  "layout_type",
  "positions_count",
  "description",
  "is_cut_only",
  "tool_code_new",
  "tool_code_orig",
  "sheet_size",
  "print_machine",
  "die_cut_device",
  "shape_code",
  "shape_type",
  "width_mm",
  "height_mm",
  "positions_on_sheet",
  "is_primary",
] as const;

export type ImpositionExportRow = Record<(typeof IMPOSITION_EXPORT_HEADERS)[number], string | number | boolean>;

export type ImpositionExportSource = {
  imposition_code: string;
  layout_type: string;
  positions_count: number;
  description: string | null;
  is_cut_only: boolean;
  tool: { tool_code_new: string; tool_code_orig: string } | null;
  sheet_size: { name: string } | null;
  print_machine: { name: string } | null;
  die_cut_device: { name: string } | null;
  shapes: Array<{
    positions_on_sheet: number;
    is_primary: boolean;
    shape: {
      shape_code: string;
      shape_type: string;
      width_mm: unknown;
      height_mm: unknown;
    } | null;
  }>;
};

function decimalStr(v: unknown): string {
  if (v == null) return "";
  return String(v);
}

function headerFields(imp: ImpositionExportSource): Omit<
  ImpositionExportRow,
  | "shape_code"
  | "shape_type"
  | "width_mm"
  | "height_mm"
  | "positions_on_sheet"
  | "is_primary"
> {
  return {
    imposition_code: imp.imposition_code,
    layout_type: imp.layout_type,
    positions_count: imp.positions_count,
    description: imp.description ?? "",
    is_cut_only: imp.is_cut_only,
    tool_code_new: imp.tool?.tool_code_new ?? "",
    tool_code_orig: imp.tool?.tool_code_orig ?? "",
    sheet_size: imp.sheet_size?.name ?? "",
    print_machine: imp.print_machine?.name ?? "",
    die_cut_device: imp.die_cut_device?.name ?? "",
  };
}

/** Rozbalí montáže na flat řádky (užitek / prázdný tvar). */
export function mapImpositionsToExportRows(
  impositions: ImpositionExportSource[]
): ImpositionExportRow[] {
  const rows: ImpositionExportRow[] = [];

  for (const imp of impositions) {
    const base = headerFields(imp);
    if (!imp.shapes.length) {
      rows.push({
        ...base,
        shape_code: "",
        shape_type: "",
        width_mm: "",
        height_mm: "",
        positions_on_sheet: "",
        is_primary: "",
      });
      continue;
    }
    for (const s of imp.shapes) {
      rows.push({
        ...base,
        shape_code: s.shape?.shape_code ?? "",
        shape_type: s.shape?.shape_type ?? "",
        width_mm: decimalStr(s.shape?.width_mm),
        height_mm: decimalStr(s.shape?.height_mm),
        positions_on_sheet: s.positions_on_sheet,
        is_primary: s.is_primary,
      });
    }
  }

  return rows;
}
