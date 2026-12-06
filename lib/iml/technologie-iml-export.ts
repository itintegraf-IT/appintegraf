/** Flat export IML rozkresů — 1 řádek = 1 technologie_products (nebo hlavička bez produktů). */

export const TECHNOLOGIE_IML_EXPORT_HEADERS = [
  "code",
  "name",
  "sheet_type",
  "format_text",
  "sheet_size",
  "print_machine",
  "note",
] as const;

export type TechnologieImlExportRow = Record<
  (typeof TECHNOLOGIE_IML_EXPORT_HEADERS)[number],
  string
>;

export type TechnologieImlExportSource = {
  code: string;
  technologie_sheet_types: { name: string } | null;
  technologie_sheet_sizes: { name: string } | null;
  shared_machines: { name: string } | null;
  technologie_products: Array<{
    name: string;
    format_text: string | null;
    note: string | null;
  }>;
};

function headerFields(
  item: TechnologieImlExportSource
): Pick<TechnologieImlExportRow, "code" | "sheet_type" | "sheet_size" | "print_machine"> {
  return {
    code: item.code,
    sheet_type: item.technologie_sheet_types?.name ?? "",
    sheet_size: item.technologie_sheet_sizes?.name ?? "",
    print_machine: item.shared_machines?.name ?? "",
  };
}

/** Rozbalí IML technologie na flat řádky (produkt / prázdný název). */
export function mapTechnologieImlToExportRows(
  items: TechnologieImlExportSource[]
): TechnologieImlExportRow[] {
  const rows: TechnologieImlExportRow[] = [];

  for (const item of items) {
    const base = headerFields(item);
    if (!item.technologie_products.length) {
      rows.push({
        ...base,
        name: "",
        format_text: "",
        note: "",
      });
      continue;
    }
    for (const p of item.technologie_products) {
      rows.push({
        ...base,
        name: p.name,
        format_text: p.format_text ?? "",
        note: p.note ?? "",
      });
    }
  }

  return rows;
}
