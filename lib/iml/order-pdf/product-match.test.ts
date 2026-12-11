import { describe, expect, it } from "vitest";
import {
  buildProductCodeIndexes,
  duplicateProductIdWarnings,
  enrichParsedItemFromProduct,
  matchProductByCodes,
  resolveOrderPdfProductMatch,
  type ProductCodeRow,
} from "./product-match";

const orklaProduct: ProductCodeRow = {
  id: 1,
  ig_code: "219010549",
  client_code: "322081",
  client_name: "TORO zvěřinový bujon",
  ig_short_name: null,
  customer_id: 10,
};

const psPlastyLid: ProductCodeRow = {
  id: 55,
  ig_code: "02-02-455",
  client_code: "18744",
  client_name: "Srdce Domova víčko",
  ig_short_name: null,
  customer_id: 42,
};

const otherCustomerSameCode: ProductCodeRow = {
  id: 99,
  ig_code: "99-99-999",
  client_code: "18744",
  client_name: "Cizí produkt se stejným client_code",
  ig_short_name: null,
  customer_id: 7,
};

const kJarmarkLid: ProductCodeRow = {
  id: 100,
  ig_code: "02-02-502",
  client_code: "19562",
  client_name: "K-Jarmark víčko",
  ig_short_name: null,
  customer_id: 42,
};

const kkLidWrongClient: ProductCodeRow = {
  id: 3875,
  ig_code: "02-02-417",
  client_code: "18582",
  client_name: "KK Jogurt víčko",
  ig_short_name: null,
  customer_id: 42,
};

describe("matchProductByCodes", () => {
  const indexes = buildProductCodeIndexes([orklaProduct]);

  it("najde produkt podle Orkla Material No uloženého v ig_code", () => {
    const r = matchProductByCodes(indexes, ["219010549", "322081"]);
    expect(r.product?.id).toBe(1);
    expect(r.matchedBy).toBe("ig_code");
    expect(r.matchedCode).toBe("219010549");
  });

  it("najde produkt podle Your Material No uloženého v client_code", () => {
    const indexesSwapped = buildProductCodeIndexes([
      { ...orklaProduct, ig_code: "322081", client_code: "219010549" },
    ]);
    const r = matchProductByCodes(indexesSwapped, ["219010549", "322081"]);
    expect(r.product?.id).toBe(1);
    expect(r.matchedBy).toBe("client_code");
  });

  it("najde produkt jen podle druhého kódu", () => {
    const r = matchProductByCodes(indexes, [null, "322081"]);
    expect(r.product?.id).toBe(1);
    expect(r.matchedBy).toBe("client_code");
  });

  it("najde produkt jen podle kódu klienta (bez IG v PDF)", () => {
    const idx = buildProductCodeIndexes([psPlastyLid]);
    const r = matchProductByCodes(idx, ["18744", null]);
    expect(r.product?.id).toBe(55);
    expect(r.matchedBy).toBe("client_code");
    expect(r.matchedCode).toBe("18744");
  });

  it("u NN-NN-NNN preferuje ig_code před client_code mapou", () => {
    const idx = buildProductCodeIndexes([kJarmarkLid, kkLidWrongClient]);
    const r = matchProductByCodes(idx, ["02-02-502"]);
    expect(r.product?.id).toBe(100);
    expect(r.matchedBy).toBe("ig_code");
  });

  it("vrátí null pokud žádný kód neodpovídá", () => {
    const r = matchProductByCodes(indexes, ["999999"]);
    expect(r.product).toBeNull();
  });

  it("preferuje produkty preferredCustomerId při stejném client_code", () => {
    const idx = buildProductCodeIndexes(
      [otherCustomerSameCode, psPlastyLid],
      42
    );
    const r = matchProductByCodes(idx, ["18744"]);
    expect(r.product?.id).toBe(55);
    expect(r.product?.ig_code).toBe("02-02-455");
  });

  it("preferredIndexes mají přednost před globálním indexem", () => {
    const global = buildProductCodeIndexes([otherCustomerSameCode]);
    const preferred = buildProductCodeIndexes([psPlastyLid]);
    const r = matchProductByCodes(global, ["18744"], preferred);
    expect(r.product?.id).toBe(55);
  });
});

describe("resolveOrderPdfProductMatch", () => {
  it("při konfliktu IG vs client_code použije IG a varuje", () => {
    // Client 19562 omylem na KK; správný IG 02-02-502 je na K-Jarmark
    const broken = buildProductCodeIndexes([
      { ...kkLidWrongClient, client_code: "19562" },
      { ...kJarmarkLid, client_code: "99999" },
    ]);
    const r = resolveOrderPdfProductMatch(broken, "19562", "02-02-502");
    expect(r.product?.id).toBe(100);
    expect(r.matchedBy).toBe("ig_code");
    expect(r.warnings.some((w) => /konflikt kódů/i.test(w))).toBe(true);
  });

  it("bez IG spadne na kód klienta", () => {
    const idx = buildProductCodeIndexes([psPlastyLid]);
    const r = resolveOrderPdfProductMatch(idx, "18744", null);
    expect(r.product?.id).toBe(55);
    expect(r.matchedBy).toBe("client_code");
    expect(r.warnings).toHaveLength(0);
  });

  it("když IG v PDF je, ale v katalogu chybí, nepoužije client_code fallback", () => {
    const idx = buildProductCodeIndexes([psPlastyLid, kJarmarkLid]);
    const r = resolveOrderPdfProductMatch(idx, "18744", "02-02-999");
    expect(r.product).toBeNull();
    expect(r.matchedBy).toBeNull();
    expect(r.warnings.some((w) => /nenalezen/i.test(w))).toBe(true);
    expect(r.warnings.some((w) => /nepoužije/i.test(w) || /náhrada/i.test(w))).toBe(
      true
    );
  });

  it("PDF IG existuje → match dle IG", () => {
    const idx = buildProductCodeIndexes([kJarmarkLid, kkLidWrongClient]);
    const r = resolveOrderPdfProductMatch(idx, "19562", "02-02-502");
    expect(r.product?.id).toBe(100);
    expect(r.matchedBy).toBe("ig_code");
  });

  it("bez IG v PDF → match dle client_code", () => {
    const idx = buildProductCodeIndexes([psPlastyLid]);
    const r = resolveOrderPdfProductMatch(idx, "18744", null);
    expect(r.product?.id).toBe(55);
    expect(r.matchedBy).toBe("client_code");
  });
});

describe("duplicateProductIdWarnings", () => {
  it("hlásí stejný produkt na více řádcích", () => {
    const warnings = duplicateProductIdWarnings([
      { productId: 3875, customerMaterialNo: "19562" },
      { productId: 100, customerMaterialNo: "19561" },
      { productId: 3875, customerMaterialNo: "18582" },
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("3875");
    expect(warnings[0]).toContain("19562");
    expect(warnings[0]).toContain("18582");
  });

  it("bez duplicit nic nehlásí", () => {
    expect(
      duplicateProductIdWarnings([
        { productId: 1, customerMaterialNo: "a" },
        { productId: 2, customerMaterialNo: "b" },
      ])
    ).toEqual([]);
  });
});

describe("enrichParsedItemFromProduct", () => {
  it("doplní IG a itemNo z produktu po matchi přes client_code", () => {
    const enriched = enrichParsedItemFromProduct(
      {
        itemNo: "18744",
        customerMaterialNo: "18744",
        yourMaterialNo: null,
      },
      psPlastyLid
    );
    expect(enriched.yourMaterialNo).toBe("02-02-455");
    expect(enriched.customerMaterialNo).toBe("18744");
    expect(enriched.itemNo).toBe("02-02-455");
  });
});
