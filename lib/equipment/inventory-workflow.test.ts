import { describe, expect, it } from "vitest";
import { inventoryTransition, submitBlockers } from "./inventory-workflow";

const responsible = { isManager: false, canWrite: true };
const manager = { isManager: true, canWrite: true };
const outsider = { isManager: false, canWrite: false };

describe("inventoryTransition", () => {
  it("in_progress + submit s právem zápisu → submitted", () => {
    expect(inventoryTransition("in_progress", "submit", responsible)).toEqual({ ok: true, status: "submitted" });
  });

  it("in_progress + submit bez práva zápisu → 403", () => {
    expect(inventoryTransition("in_progress", "submit", outsider)).toMatchObject({ ok: false, httpStatus: 403 });
  });

  it("submitted + approve bez správy → 403", () => {
    expect(inventoryTransition("submitted", "approve", responsible)).toMatchObject({ ok: false, httpStatus: 403 });
  });

  it("submitted + approve se správou → approved", () => {
    expect(inventoryTransition("submitted", "approve", manager)).toEqual({ ok: true, status: "approved" });
  });

  it("submitted + return se správou → in_progress", () => {
    expect(inventoryTransition("submitted", "return", manager)).toEqual({ ok: true, status: "in_progress" });
  });

  it("submitted + return bez správy → 403", () => {
    expect(inventoryTransition("submitted", "return", responsible)).toMatchObject({ ok: false, httpStatus: 403 });
  });

  it.each(["submit", "return", "approve"] as const)("approved + %s → 409 (i pro správu)", (action) => {
    expect(inventoryTransition("approved", action, manager)).toMatchObject({ ok: false, httpStatus: 409 });
    expect(inventoryTransition("approved", action, outsider)).toMatchObject({ ok: false, httpStatus: 409 });
  });

  it("in_progress + approve → 409 (nejdřív musí být odevzdaná), i bez správy", () => {
    expect(inventoryTransition("in_progress", "approve", manager)).toMatchObject({ ok: false, httpStatus: 409 });
    expect(inventoryTransition("in_progress", "approve", responsible)).toMatchObject({ ok: false, httpStatus: 409 });
  });

  it("in_progress + return → 409", () => {
    expect(inventoryTransition("in_progress", "return", manager)).toMatchObject({ ok: false, httpStatus: 409 });
  });

  it("submitted + submit → 409 (už odevzdaná)", () => {
    expect(inventoryTransition("submitted", "submit", responsible)).toMatchObject({ ok: false, httpStatus: 409 });
  });

  it.each(["completed", "", "cokoli"])("neznámý stav %j → 409", (status) => {
    expect(inventoryTransition(status, "submit", manager)).toMatchObject({ ok: false, httpStatus: 409 });
  });

  it("chybové hlášky jsou česky a bez interních kódů", () => {
    const results = [
      inventoryTransition("approved", "submit", manager),
      inventoryTransition("submitted", "approve", responsible),
      inventoryTransition("in_progress", "return", manager),
      inventoryTransition("completed", "approve", manager),
    ];
    for (const res of results) {
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.length).toBeGreaterThan(0);
        expect(res.error).not.toMatch(/approved|submitted|in_progress|completed|submit|approve|return/);
      }
    }
  });
});

type Line = {
  line_status: string;
  explanation: string | null;
  found_method: string | null;
  expected_qty: number | null;
  counted_qty: number | null;
  item_quantity: number;
};
const line = (
  line_status: string,
  explanation: string | null = null,
  found_method: string | null = null,
  qty: Partial<Pick<Line, "expected_qty" | "counted_qty" | "item_quantity">> = {}
): Line => ({
  line_status,
  explanation,
  found_method,
  expected_qty: 1,
  counted_qty: null,
  item_quantity: 1,
  ...qty,
});

describe("submitBlockers", () => {
  it("vše nalezené → bez překážek", () => {
    expect(
      submitBlockers([line("found", null, "scan"), line("unexpected", null, "scan"), line("extra", null, "scan")], "scan")
    ).toEqual([]);
  });

  it("chybějící řádek bez vysvětlení → hláška", () => {
    expect(submitBlockers([line("missing"), line("found", null, "scan")], "scan")).toEqual([
      "U 1 chybějící položky chybí vysvětlení",
    ]);
  });

  it("počet v hlášce je gramaticky správně", () => {
    expect(submitBlockers([line("missing"), line("missing")], "scan")).toEqual([
      "U 2 chybějících položek chybí vysvětlení",
    ]);
    expect(submitBlockers(Array.from({ length: 5 }, () => line("missing", "   ")), "scan")).toEqual([
      "U 5 chybějících položek chybí vysvětlení",
    ]);
  });

  it("chybějící řádek s vysvětlením odevzdání neblokuje", () => {
    expect(submitBlockers([line("missing", "Vyřazeno, čeká na zápis")], "scan")).toEqual([]);
  });

  it("dokladem: neověřený řádek → „Neověřeno dokladem: 1“", () => {
    const res = submitBlockers([line("missing"), line("found", null, "document")], "document");
    expect(res).toHaveLength(1);
    expect(res[0]).toContain("Neověřeno dokladem: 1");
  });

  it("dokladem: neověřený řádek s vysvětlením (např. prodané auto) odevzdání neblokuje", () => {
    expect(submitBlockers([line("missing", "Prodáno 11/2026"), line("found", null, "document")], "document")).toEqual([]);
  });

  it("počítaná položka nalezená skenem / ručně bez počtu → hláška „chybí zjištěný počet“", () => {
    const counted = { expected_qty: 50, item_quantity: 50 };
    expect(submitBlockers([line("found", null, "scan", counted)], "scan")).toEqual([
      "U 1 počítané položky chybí zjištěný počet",
    ]);
    expect(
      submitBlockers(
        [line("unexpected", null, "manual", counted), line("extra", null, "scan", counted), line("found", null, "scan", counted)],
        "scan"
      )
    ).toEqual(["U 3 počítaných položek chybí zjištěný počet"]);
  });

  it("chybí vysvětlení i počet → obě hlášky", () => {
    expect(submitBlockers([line("missing"), line("found", null, "scan", { expected_qty: 5, item_quantity: 5 })], "scan")).toEqual([
      "U 1 chybějící položky chybí vysvětlení",
      "U 1 počítané položky chybí zjištěný počet",
    ]);
  });

  it("počet zadaný, kusová položka, chybějící řádek a ověření dokladem počet nevyžadují", () => {
    expect(
      submitBlockers(
        [
          line("found", null, "scan", { expected_qty: 5, item_quantity: 5, counted_qty: 5 }),
          line("found", null, "scan"),
          line("missing", "Nenalezeno", null, { expected_qty: 5, item_quantity: 5 }),
          line("found", null, "document", { expected_qty: 5, item_quantity: 5 }),
        ],
        "document"
      )
    ).toEqual([]);
  });
});
