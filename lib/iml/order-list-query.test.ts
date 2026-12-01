import { describe, expect, it } from "vitest";
import {
  buildOrderListOrderBy,
  buildOrderListWhere,
  isOrderListSortKey,
} from "./order-list-query";

describe("buildOrderListWhere", () => {
  it("bez filtrů vrátí prázdný where", () => {
    expect(buildOrderListWhere({})).toEqual({});
  });

  it("filtruje zákazníka a stav", () => {
    expect(
      buildOrderListWhere({ customerId: "12", status: "new" })
    ).toEqual({ customer_id: 12, status: "new" });
  });

  it("search skládá OR přes číslo, zakázku a jméno zákazníka", () => {
    const where = buildOrderListWhere({ search: "JOB-1" });
    expect(where.OR).toEqual([
      { order_number: { contains: "JOB-1" } },
      { job_number: { contains: "JOB-1" } },
      { iml_customers: { name: { contains: "JOB-1" } } },
    ]);
  });

  it("ignoruje neplatné customer_id", () => {
    expect(buildOrderListWhere({ customerId: "abc" })).toEqual({});
  });
});

describe("buildOrderListOrderBy", () => {
  it("fallback na order_date desc", () => {
    expect(buildOrderListOrderBy("", "")).toEqual([
      { order_date: "desc" },
      { id: "desc" },
    ]);
    expect(buildOrderListOrderBy("nope", "asc")).toEqual([
      { order_date: "desc" },
      { id: "desc" },
    ]);
  });

  it("mapuje whitelist včetně zákazníka", () => {
    expect(buildOrderListOrderBy("order_number", "asc")).toEqual([
      { order_number: "asc" },
      { id: "desc" },
    ]);
    expect(buildOrderListOrderBy("customer", "desc")).toEqual([
      { iml_customers: { name: "desc" } },
      { id: "desc" },
    ]);
    expect(buildOrderListOrderBy("job_number", "desc")).toEqual([
      { job_number: "desc" },
      { id: "desc" },
    ]);
  });

  it("bez dir použije asc u platného sortu", () => {
    expect(buildOrderListOrderBy("status", null)).toEqual([
      { status: "asc" },
      { id: "desc" },
    ]);
  });
});

describe("isOrderListSortKey", () => {
  it("rozpozná platné klíče", () => {
    expect(isOrderListSortKey("order_number")).toBe(true);
    expect(isOrderListSortKey("customer")).toBe(true);
    expect(isOrderListSortKey("foo")).toBe(false);
  });
});
