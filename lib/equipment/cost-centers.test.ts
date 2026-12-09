import { describe, expect, it } from "vitest";
import {
  COST_CENTERS,
  SMALL_ASSET_GL_ACCOUNT,
  convertLegacyCostCenter,
  costCenterName,
  isCostCenterCode,
} from "./cost-centers";

describe("convertLegacyCostCenter", () => {
  it("převede staré kódy středisek na kódy ABRA Gen", () => {
    expect(convertLegacyCostCenter("140")).toBe("1010");
    expect(convertLegacyCostCenter(130)).toBe("1010");
    expect(convertLegacyCostCenter(" 90 ")).toBe("1050");
    expect(convertLegacyCostCenter("80")).toBe("1040");
    expect(convertLegacyCostCenter("100")).toBe("1012");
    expect(convertLegacyCostCenter("110")).toBe("1030");
    expect(convertLegacyCostCenter("120")).toBe("1011");
  });

  it("platný nový kód vrátí beze změny", () => {
    expect(convertLegacyCostCenter("1050")).toBe("1050");
  });

  it("0, neznámý kód a prázdná hodnota → null", () => {
    expect(convertLegacyCostCenter("0")).toBeNull();
    expect(convertLegacyCostCenter("999")).toBeNull();
    expect(convertLegacyCostCenter(null)).toBeNull();
    expect(convertLegacyCostCenter("")).toBeNull();
  });
});

describe("číselník středisek", () => {
  it("pozná platný kód", () => {
    expect(isCostCenterCode("1010")).toBe(true);
    expect(isCostCenterCode("140")).toBe(false);
  });

  it("vrátí název střediska", () => {
    expect(costCenterName("1051")).toBe("IT");
    expect(costCenterName("140")).toBeNull();
    expect(costCenterName(null)).toBeNull();
  });

  it("každý převedený kód je v číselníku", () => {
    for (const old of ["80", "90", "100", "110", "120", "130", "140"]) {
      const code = convertLegacyCostCenter(old);
      expect(code && isCostCenterCode(code)).toBe(true);
    }
  });

  it("kódy číselníku jsou unikátní", () => {
    const codes = COST_CENTERS.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(11);
  });

  it("účet drobného majetku", () => {
    expect(SMALL_ASSET_GL_ACCOUNT).toBe("501700");
  });
});
