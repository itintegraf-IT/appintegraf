import { describe, expect, it } from "vitest";
import { planBaselineImport } from "@/lib/equipment/baseline-import/plan";
import { computeBaselineTotals } from "@/lib/equipment/baseline-import/totals";
import type { BaselineDbContext, BaselineDbItem, BaselineRow } from "@/lib/equipment/baseline-import/types";

/** Vymyšlená data. */
function row(p: Partial<BaselineRow> & Pick<BaselineRow, "action" | "source">): BaselineRow {
  return {
    rowNumber: 2,
    assetTag: null,
    name: null,
    category: null,
    quantity: null,
    oldQuantity: null,
    unitPrice: null,
    purchaseDate: null,
    inServiceDate: null,
    costCenter: null,
    glAccount: null,
    roomCode: null,
    document: null,
    supplier: null,
    reason: null,
    date: null,
    note: null,
    ...p,
  };
}

function item(p: Partial<BaselineDbItem> & Pick<BaselineDbItem, "id">): BaselineDbItem {
  return {
    asset_tag: null,
    name: `Položka ${p.id}`,
    status: "skladem",
    room_id: null,
    quantity: 1,
    purchase_price: null,
    purchase_date: null,
    in_service_date: null,
    cost_center: null,
    gl_account: null,
    invoice_number: null,
    supplier: null,
    origin_note: null,
    disposed_at: null,
    hasOpenAssignment: false,
    ...p,
  };
}

function ctx(items: BaselineDbItem[]): BaselineDbContext {
  return { items, rooms: [], categories: [{ id: 7, name: "Nábytek" }], series: { start: 140000, lastIssued: null } };
}

function totals(rows: BaselineRow[], c: BaselineDbContext) {
  const plan = planBaselineImport(rows, c);
  return computeBaselineTotals(rows, plan.rows, c);
}

describe("computeBaselineTotals", () => {
  it("referenční stav, rozdíl z inventury a stav po provedení", () => {
    const c = ctx([item({ id: 1, asset_tag: "900001" }), item({ id: 2, asset_tag: "900002", quantity: 4 })]);
    const rows = [
      row({ action: "doplnit", source: "d:1", assetTag: "900001", unitPrice: "100.00", quantity: 1, glAccount: "501700" }),
      row({ action: "doplnit", source: "d:2", assetTag: "900002", unitPrice: "50.00", quantity: 4, glAccount: "501700" }),
      row({ action: "kusy", source: "k:2", assetTag: "900002", quantity: 6, oldQuantity: 4 }),
    ];
    const t = totals(rows, c);
    expect(t.referenceCount).toBe(2);
    expect(t.referenceValue).toBe("300.00");
    expect(t.inventoryDifference).toBe("100.00");
    expect(t.afterCount).toBe(2);
    expect(t.afterValue).toBe("400.00");
    expect(t.unpricedNew).toBe(0);
    expect(t.outsidePackageCount).toBe(0);
    expect(t.outsidePackageValue).toBe("0.00");
    // planBaselineImport vrací stejné součty
    expect(planBaselineImport(rows, c).totals).toEqual(t);
  });

  it("manko je záporný rozdíl; vyřazení a nové položky v součtu po provedení", () => {
    const c = ctx([
      item({ id: 1, asset_tag: "900001", purchase_price: "10.10", gl_account: "501700", quantity: 3 }),
      item({ id: 2, asset_tag: "900002", purchase_price: "999.99", gl_account: "501700" }),
      item({ id: 3, asset_tag: "900003", purchase_price: "0.05", gl_account: "501700", quantity: 7 }),
      item({ id: 4, asset_tag: "900004", purchase_price: "500.00" }), // odepisovaný — mimo součty
      item({ id: 5, asset_tag: "900005", purchase_price: "1.00", gl_account: "501700", status: "vyřazeno" }),
    ]);
    const rows = [
      row({ action: "kusy", source: "k:1", assetTag: "900001", quantity: 1, oldQuantity: 3 }),
      row({ action: "vyradit", source: "v:2", assetTag: "900002", date: "2026-09-30" }),
      row({ action: "zalozit", source: "z:1", name: "Nová", category: "Nábytek", quantity: 2, unitPrice: "0.10", glAccount: "501700" }),
      row({ action: "zalozit", source: "z:2", name: "Nález", category: "Nábytek" }),
    ];
    const t = totals(rows, c);
    expect(t.inventoryDifference).toBe("-20.20");
    // reference: jen zalozit s účtem a cenou → 0,10 × 2
    expect(t.referenceCount).toBe(1);
    expect(t.referenceValue).toBe("0.20");
    // po provedení: 900001 (10,10 × 1) + 900003 (0,05 × 7) + nová (0,10 × 2); nález bez účtu se nepočítá
    expect(t.afterCount).toBe(3);
    expect(t.afterValue).toBe("10.65");
    expect(t.unpricedNew).toBe(1);
    expect(t.outsidePackageCount).toBe(1);
    expect(t.outsidePackageValue).toBe("0.35");
  });

  it("konfliktní řádky se do stavu po provedení nepromítnou", () => {
    const c = ctx([item({ id: 1, asset_tag: "900001", purchase_price: "100.00", gl_account: "501700", quantity: 5 })]);
    const rows = [row({ action: "kusy", source: "k:1", assetTag: "900001", quantity: 9, oldQuantity: 4 })];
    const t = totals(rows, c);
    expect(t.inventoryDifference).toBe("0.00");
    expect(t.afterValue).toBe("500.00");
  });

  it("po provedení opravy kusů (řádek je teď Beze změny) součty dál sedí: po = reference + rozdíl + mimo balíček", () => {
    // Stav DB po zápisu: cena i účet doplněné, kusy už opravené 4 → 6.
    const c = ctx([item({ id: 2, asset_tag: "900002", quantity: 6, purchase_price: "50.00", gl_account: "501700" })]);
    const rows = [
      row({ action: "doplnit", source: "d:2", assetTag: "900002", unitPrice: "50.00", quantity: 4, glAccount: "501700" }),
      row({ action: "kusy", source: "k:2", assetTag: "900002", quantity: 6, oldQuantity: 4 }),
    ];
    const plan = planBaselineImport(rows, c);
    expect(plan.rows.map((r) => r.state)).toEqual(["unchanged", "unchanged"]);
    for (const t of [plan.totals, computeBaselineTotals(rows, plan.rows, c, { simulate: false })]) {
      expect(t.referenceValue).toBe("200.00");
      expect(t.inventoryDifference).toBe("100.00");
      expect(t.afterValue).toBe("300.00");
      expect(t.outsidePackageValue).toBe("0.00");
    }
  });

  it("součty po provedení bez simulace: nevybrané řádky Provede se se nezapočítají", () => {
    const c = ctx([
      item({ id: 1, asset_tag: "900001", quantity: 4, purchase_price: "100.00", gl_account: "501700" }),
      item({ id: 2, asset_tag: "900002" }),
    ]);
    const rows = [
      row({ action: "kusy", source: "k:1", assetTag: "900001", quantity: 6, oldQuantity: 4 }),
      row({ action: "doplnit", source: "d:2", assetTag: "900002", unitPrice: "30.00", glAccount: "501700" }),
      row({ action: "zalozit", source: "z:1", name: "Nová", category: "Nábytek", unitPrice: "10.00", glAccount: "501700" }),
    ];
    const plan = planBaselineImport(rows, c);
    expect(plan.rows.map((r) => r.state)).toEqual(["apply", "apply", "apply"]);
    // Náhled simuluje všechny řádky Provede se.
    expect(plan.totals).toMatchObject({ afterCount: 3, afterValue: "640.00", inventoryDifference: "200.00" });

    // Po provedení se nic z toho nezapsalo (nevybráno / chyba dávky) → skutečný stav DB.
    const after = computeBaselineTotals(rows, plan.rows, c, { simulate: false });
    expect(after).toMatchObject({
      referenceCount: 2,
      referenceValue: "40.00",
      afterCount: 1,
      afterValue: "400.00",
      inventoryDifference: "0.00",
      outsidePackageCount: 0,
    });
    expect(planBaselineImport(rows, c, { simulate: false }).totals).toEqual(after);
  });
});
