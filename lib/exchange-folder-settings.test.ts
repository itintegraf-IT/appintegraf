import { describe, expect, it } from "vitest";
import { normalizeExchangePath } from "./exchange-folder-settings";

describe("normalizeExchangePath", () => {
  it("sjednotí lomítka a zachová UNC prefix", () => {
    expect(normalizeExchangePath("//SRV-IGFiles/NewIgis/IN")).toBe(
      "\\\\SRV-IGFiles\\NewIgis\\IN"
    );
    expect(normalizeExchangePath("\\\\SRV-IGFiles\\NewIgis\\IN")).toBe(
      "\\\\SRV-IGFiles\\NewIgis\\IN"
    );
  });

  it("zhustí trojitá lomítka na začátku", () => {
    expect(normalizeExchangePath("\\\\\\SRV\\share\\folder")).toBe(
      "\\\\SRV\\share\\folder"
    );
  });

  it("ořeže trailing backslash u podsložky", () => {
    expect(normalizeExchangePath("\\\\SRV\\share\\IN\\")).toBe("\\\\SRV\\share\\IN");
  });

  it("ořeže trailing u kořene share", () => {
    expect(normalizeExchangePath("\\\\SRV\\share\\")).toBe("\\\\SRV\\share");
  });

  it("prázdné zůstane prázdné", () => {
    expect(normalizeExchangePath("  ")).toBe("");
    expect(normalizeExchangePath(null)).toBe("");
  });
});
