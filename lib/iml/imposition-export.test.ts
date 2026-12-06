import { describe, expect, it } from "vitest";
import { mapImpositionsToExportRows } from "./imposition-export";

describe("mapImpositionsToExportRows", () => {
  it("bez užitků vrátí jeden řádek s prázdným tvarem", () => {
    const rows = mapImpositionsToExportRows([
      {
        imposition_code: "MT-EMPTY",
        layout_type: "SOLO",
        positions_count: 12,
        description: null,
        is_cut_only: false,
        tool: { tool_code_new: "IML1", tool_code_orig: "A01" },
        sheet_size: null,
        print_machine: null,
        die_cut_device: { name: "Příklop" },
        shapes: [],
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.imposition_code).toBe("MT-EMPTY");
    expect(rows[0]?.positions_count).toBe(12);
    expect(rows[0]?.shape_code).toBe("");
    expect(rows[0]?.tool_code_orig).toBe("A01");
    expect(rows[0]?.die_cut_device).toBe("Příklop");
  });

  it("SET montáž → jeden řádek na tvar", () => {
    const rows = mapImpositionsToExportRows([
      {
        imposition_code: "MT-SET",
        layout_type: "SET",
        positions_count: 48,
        description: "test",
        is_cut_only: false,
        tool: null,
        sheet_size: { name: "B1" },
        print_machine: { name: "Komori" },
        die_cut_device: null,
        shapes: [
          {
            positions_on_sheet: 24,
            is_primary: true,
            shape: {
              shape_code: "02-02-358",
              shape_type: "víčko",
              width_mm: 95,
              height_mm: 95,
            },
          },
          {
            positions_on_sheet: 24,
            is_primary: false,
            shape: {
              shape_code: "02-01-358",
              shape_type: "kelímek",
              width_mm: 90,
              height_mm: 100,
            },
          },
        ],
      },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.shape_code).toBe("02-02-358");
    expect(rows[0]?.positions_on_sheet).toBe(24);
    expect(rows[0]?.is_primary).toBe(true);
    expect(rows[0]?.sheet_size).toBe("B1");
    expect(rows[1]?.shape_code).toBe("02-01-358");
    expect(rows[1]?.is_primary).toBe(false);
  });
});
