import { describe, expect, it } from "vitest";
import {
  DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS,
  parseStoredOrderListColumnPrefs,
  resolveVisibleOrderListColumnIds,
} from "./order-list-columns";

describe("order-list-columns", () => {
  it("výchozí sloupce vždy obsahují locked", () => {
    const ids = resolveVisibleOrderListColumnIds(null);
    expect(ids).toContain("order_number");
    expect(ids).toContain("actions");
    expect(ids).toEqual(DEFAULT_VISIBLE_ORDER_LIST_COLUMN_IDS);
  });

  it("doplní locked při skrytí ostatních", () => {
    const ids = resolveVisibleOrderListColumnIds(["customer", "total"]);
    expect(ids[0] === "order_number" || ids.includes("order_number")).toBe(true);
    expect(ids).toContain("actions");
    expect(ids).toContain("customer");
    expect(ids).toContain("total");
  });

  it("parsuje uložené preference", () => {
    const raw = JSON.stringify({
      version: 1,
      visibleColumnIds: ["order_number", "customer", "actions"],
    });
    const ids = parseStoredOrderListColumnPrefs(raw);
    expect(ids).toContain("order_number");
    expect(ids).toContain("customer");
    expect(ids).toContain("actions");
  });
});
