import { describe, expect, it } from "vitest";
import { mapTechnologieImlToExportRows } from "./technologie-iml-export";

describe("mapTechnologieImlToExportRows", () => {
  it("bez produktů vrátí jeden řádek s prázdným názvem", () => {
    const rows = mapTechnologieImlToExportRows([
      {
        code: "R-EMPTY",
        technologie_sheet_types: { name: "PP" },
        technologie_sheet_sizes: null,
        shared_machines: { name: "Komori" },
        technologie_products: [],
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.code).toBe("R-EMPTY");
    expect(rows[0]?.name).toBe("");
    expect(rows[0]?.sheet_type).toBe("PP");
    expect(rows[0]?.print_machine).toBe("Komori");
  });

  it("SET s více názvy → jeden řádek na produkt, stejný code", () => {
    const rows = mapTechnologieImlToExportRows([
      {
        code: "R-SET",
        technologie_sheet_types: { name: "PET" },
        technologie_sheet_sizes: { name: "B1" },
        shared_machines: null,
        technologie_products: [
          { name: "Víčko", format_text: "95×95", note: "A" },
          { name: "Kelímek", format_text: "90×100", note: null },
        ],
      },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.code).toBe("R-SET");
    expect(rows[0]?.name).toBe("Víčko");
    expect(rows[0]?.format_text).toBe("95×95");
    expect(rows[0]?.note).toBe("A");
    expect(rows[0]?.sheet_size).toBe("B1");
    expect(rows[1]?.code).toBe("R-SET");
    expect(rows[1]?.name).toBe("Kelímek");
    expect(rows[1]?.format_text).toBe("90×100");
    expect(rows[1]?.note).toBe("");
  });
});
