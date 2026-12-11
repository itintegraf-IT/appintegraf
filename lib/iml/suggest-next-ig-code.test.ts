import { describe, expect, it } from "vitest";
import {
  formatIgCode,
  mapShapeTypeToIgLabelType,
  parseIgCodeSegments,
  suggestNextIgCode,
} from "./suggest-next-ig-code";

describe("mapShapeTypeToIgLabelType", () => {
  it("mapuje CUP/LID/WRAP", () => {
    expect(mapShapeTypeToIgLabelType("CUP")).toBe("01");
    expect(mapShapeTypeToIgLabelType("lid")).toBe("02");
    expect(mapShapeTypeToIgLabelType(" Wrap ")).toBe("03");
  });

  it("vrací null pro OTHER a prázdné", () => {
    expect(mapShapeTypeToIgLabelType("OTHER")).toBeNull();
    expect(mapShapeTypeToIgLabelType("")).toBeNull();
    expect(mapShapeTypeToIgLabelType(null)).toBeNull();
  });
});

describe("parseIgCodeSegments / formatIgCode", () => {
  it("parsuje 2- i 3místný prefix", () => {
    expect(parseIgCodeSegments("02-01-358")).toEqual({
      prefix: "02",
      labelType: "01",
      seq: 358,
    });
    expect(parseIgCodeSegments("045-02-012")).toEqual({
      prefix: "045",
      labelType: "02",
      seq: 12,
    });
  });

  it("formátuje s paddingem", () => {
    expect(formatIgCode("02", "01", 7)).toBe("02-01-007");
  });
});

describe("suggestNextIgCode", () => {
  it("navrhne další po max v řadě (mezera nevadí)", () => {
    const r = suggestNextIgCode({
      mode: "integraf",
      prefix: "02",
      labelType: "01",
      existingIgCodes: ["02-01-010", "02-01-012", "02-02-099", "03-01-500"],
    });
    expect(r.enabled).toBe(true);
    if (r.enabled) {
      expect(r.lastCode).toBe("02-01-012");
      expect(r.suggestedCode).toBe("02-01-013");
    }
  });

  it("první kód v prázdné řadě je 001", () => {
    const r = suggestNextIgCode({
      mode: "integraf",
      prefix: "045",
      labelType: "03",
      existingIgCodes: ["02-01-100"],
    });
    expect(r.enabled).toBe(true);
    if (r.enabled) {
      expect(r.lastCode).toBeNull();
      expect(r.suggestedCode).toBe("045-03-001");
    }
  });

  it("vypne se pro mode customer", () => {
    const r = suggestNextIgCode({
      mode: "customer",
      prefix: "07",
      labelType: "01",
      existingIgCodes: ["07-01-001"],
    });
    expect(r.enabled).toBe(false);
    if (!r.enabled) expect(r.reason).toMatch(/vlastní kódy/i);
  });

  it("vypne se bez prefixu", () => {
    const r = suggestNextIgCode({
      mode: "integraf",
      prefix: null,
      labelType: "01",
      existingIgCodes: [],
    });
    expect(r.enabled).toBe(false);
  });

  it("přeskočí kolizi suggested kódu", () => {
    const r = suggestNextIgCode({
      mode: "integraf",
      prefix: "01",
      labelType: "01",
      existingIgCodes: ["01-01-001", "01-01-002", "01-01-003"],
    });
    expect(r.enabled).toBe(true);
    if (r.enabled) expect(r.suggestedCode).toBe("01-01-004");
  });
});
