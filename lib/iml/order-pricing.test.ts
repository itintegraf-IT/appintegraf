import { describe, expect, it } from "vitest";
import {
  applyUnitPriceToLines,
  evenlySplitTotalPrice,
  sumLineTotal,
} from "./order-pricing";

describe("order-pricing", () => {
  it("rovnoměrně rozpočítá celkovou cenu", () => {
    const priced = evenlySplitTotalPrice(
      [
        { product_id: 1, quantity: 1000, unit_price: null },
        { product_id: 1, quantity: 1000, unit_price: null },
      ],
      200
    );
    expect(priced[0].unit_price).toBe(0.1);
    expect(priced[1].unit_price).toBe(0.1);
    expect(sumLineTotal(priced)).toBeCloseTo(200, 4);
  });

  it("přiřadí jednotkovou cenu", () => {
    const priced = applyUnitPriceToLines(
      [{ product_id: 2, quantity: 500, unit_price: null }],
      0.25
    );
    expect(priced[0].unit_price).toBe(0.25);
  });
});
