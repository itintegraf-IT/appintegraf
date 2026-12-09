import { describe, expect, it } from "vitest";
import {
  buildProductCodeIndexes,
  enrichParsedItemFromProduct,
  matchProductByCodes,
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
