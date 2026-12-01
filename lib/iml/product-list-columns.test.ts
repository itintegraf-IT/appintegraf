import { describe, expect, it } from "vitest";
import {
  DEFAULT_VISIBLE_COLUMN_IDS,
  LOCKED_COLUMN_IDS,
  resolveVisibleColumnIds,
  reorderVisibleColumnIds,
  parseStoredColumnPrefs,
  columnPrefsFromIds,
  clampColumnWidth,
  resolveColumnWidths,
  parseStoredColumnWidths,
  getDefaultColumnWidth,
  formatDieCutToolListCell,
  formatDieCutToolCodeForStorage,
  formatDieCutToolListCellFromProduct,
  dieCutToolListCellTitle,
  altDieCutToolCodeFromShape,
} from "./product-list-columns";
import { buildProductListOrderBy } from "./product-list-sort";

describe("formatDieCutToolListCell", () => {
  it("primární / alternativa", () => {
    expect(formatDieCutToolListCell("A43A", "M-25")).toBe("A43A / M-25");
  });

  it("jen primární když ALT chybí nebo je stejný", () => {
    expect(formatDieCutToolListCell("A43A", null)).toBe("A43A");
    expect(formatDieCutToolListCell("A43A", "A43A")).toBe("A43A");
    expect(formatDieCutToolListCell("", "")).toBe("-");
  });

  it("storage vrací null místo pomlčky", () => {
    expect(formatDieCutToolCodeForStorage("0028A", "M-06")).toBe("0028A / M-06");
    expect(formatDieCutToolCodeForStorage("", "")).toBeNull();
  });

  it("FromProduct nepřidá ALT, když je už v uloženém poli", () => {
    expect(
      formatDieCutToolListCellFromProduct({
        die_cut_tool_code: "0028A / M-06",
        iml_shape_catalog: {
          tool_assignments: [
            { tool: { tool_code_orig: "M-06", tool_code_new: null } },
          ],
        },
      })
    ).toBe("0028A / M-06");
  });

  it("FromProduct doplní ALT u starého single-code pole", () => {
    expect(
      formatDieCutToolListCellFromProduct({
        die_cut_tool_code: "0028A",
        iml_shape_catalog: {
          tool_assignments: [
            { tool: { tool_code_orig: "M-06", tool_code_new: null } },
          ],
        },
      })
    ).toBe("0028A / M-06");
  });

  it("tooltip s popisky při obou kódech", () => {
    expect(dieCutToolListCellTitle("A43A", "M-25")).toBe(
      "Primární: A43A · Alternativa: M-25"
    );
    expect(dieCutToolListCellTitle("A43A", null)).toBe("A43A");
  });

  it("altDieCutToolCodeFromShape bere tool_code_orig", () => {
    expect(
      altDieCutToolCodeFromShape({
        tool_assignments: [
          { tool: { tool_code_orig: "M-25", tool_code_new: "IML0001" } },
        ],
      })
    ).toBe("M-25");
    expect(altDieCutToolCodeFromShape(null)).toBeNull();
  });
});

describe("resolveVisibleColumnIds", () => {
  it("vrátí výchozí sloupce bez uložené preference", () => {
    expect(resolveVisibleColumnIds(null)).toEqual(DEFAULT_VISIBLE_COLUMN_IDS);
  });

  it("vždy zahrne zamčené sloupce", () => {
    const ids = resolveVisibleColumnIds(["sku", "die_cut_tool_code"]);
    for (const locked of LOCKED_COLUMN_IDS) {
      expect(ids).toContain(locked);
    }
  });

  it("zachová pořadí volitelných sloupců", () => {
    const ids = resolveVisibleColumnIds(["format", "sku", "customer"]);
    expect(ids.indexOf("format")).toBeLessThan(ids.indexOf("sku"));
    expect(ids.indexOf("sku")).toBeLessThan(ids.indexOf("customer"));
  });

  it("ignoruje neznámá ID", () => {
    const ids = resolveVisibleColumnIds(["sku", "unknown_col" as never]);
    expect(ids).toContain("sku");
    expect(ids).not.toContain("unknown_col" as never);
  });
});

describe("reorderVisibleColumnIds", () => {
  it("přesune volitelný sloupec", () => {
    const base = resolveVisibleColumnIds(["customer", "status", "sku"]);
    const next = reorderVisibleColumnIds(base, "sku", "customer");
    expect(next.indexOf("sku")).toBeLessThan(next.indexOf("customer"));
  });

  it("neposune zamčený sloupec", () => {
    const base = resolveVisibleColumnIds(["customer", "status"]);
    const next = reorderVisibleColumnIds(base, "ig_code", "customer");
    expect(next).toEqual(base);
  });
});

describe("buildProductListOrderBy", () => {
  it("default id desc", () => {
    expect(buildProductListOrderBy("", "")).toEqual([{ id: "desc" }]);
  });

  it("řadí ig_code asc", () => {
    expect(buildProductListOrderBy("ig_code", "asc")).toEqual([
      { ig_code: "asc" },
      { id: "desc" },
    ]);
  });

  it("legacy format_desc", () => {
    expect(buildProductListOrderBy("format_desc", null)).toEqual([
      { format_width_mm: "desc" },
      { format_height_mm: "desc" },
      { id: "desc" },
    ]);
  });
});

describe("columnPrefsFromIds", () => {
  it("serializuje verzi a ID", () => {
    const prefs = columnPrefsFromIds(["sku", "print_colors_text"]);
    expect(prefs.version).toBe(1);
    expect(prefs.visibleColumnIds).toContain("ig_code");
    expect(prefs.visibleColumnIds).toContain("sku");
  });
});

describe("parseStoredColumnPrefs", () => {
  it("parsuje pole ID", () => {
    expect(parseStoredColumnPrefs(JSON.stringify(["sku", "format"]))).toContain("sku");
  });

  it("parsuje ProductListColumnPrefs objekt", () => {
    const raw = JSON.stringify({ version: 1, visibleColumnIds: ["labels_per_sheet"] });
    expect(parseStoredColumnPrefs(raw)).toContain("labels_per_sheet");
  });
});

describe("clampColumnWidth", () => {
  it("respektuje min a max u pdf sloupce", () => {
    expect(clampColumnWidth("pdf", 10)).toBe(48);
    expect(clampColumnWidth("pdf", 200)).toBe(80);
    expect(clampColumnWidth("pdf", 60)).toBe(60);
  });

  it("použije globální limity pro běžný sloupec", () => {
    expect(clampColumnWidth("name", 20)).toBe(48);
    expect(clampColumnWidth("name", 999)).toBe(480);
  });
});

describe("resolveColumnWidths", () => {
  it("doplní výchozí šířky pro viditelné sloupce", () => {
    const widths = resolveColumnWidths(["ig_code", "name"], null);
    expect(widths.ig_code).toBe(getDefaultColumnWidth("ig_code"));
    expect(widths.name).toBe(getDefaultColumnWidth("name"));
  });

  it("použije uložené šířky a clampne je", () => {
    const widths = resolveColumnWidths(["pdf"], { pdf: 10 });
    expect(widths.pdf).toBe(48);
  });

  it("ignoruje neznámá ID v uložených šířkách", () => {
    const parsed = parseStoredColumnWidths(
      JSON.stringify({ name: 200, unknown: 100 })
    );
    expect(parsed?.name).toBe(200);
    expect(parsed).not.toHaveProperty("unknown");
  });
});
