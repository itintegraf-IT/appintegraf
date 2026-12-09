import { describe, expect, it } from "vitest";
import { planBaselineImport } from "@/lib/equipment/baseline-import/plan";
import type { BaselineDbContext, BaselineDbItem, BaselineRow } from "@/lib/equipment/baseline-import/types";

/** Vymyšlená data — žádná skutečná inventární čísla ani místnosti. */
function row(p: Partial<BaselineRow> & Pick<BaselineRow, "action">): BaselineRow {
  return {
    rowNumber: 2,
    source: `t:${p.assetTag ?? "x"}:${p.action}`,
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

function ctx(items: BaselineDbItem[], extra: Partial<BaselineDbContext> = {}): BaselineDbContext {
  return {
    items,
    rooms: [
      { id: 1, code: "9001", name: "Testovací sklad", is_active: true },
      { id: 2, code: "9002", name: "Testovací kancelář", is_active: true },
      { id: 3, code: "9003", name: "Zrušená místnost", is_active: false },
    ],
    categories: [{ id: 7, name: "Nábytek" }],
    series: { start: 140000, lastIssued: null },
    ...extra,
  };
}

const plan1 = (r: BaselineRow, c: BaselineDbContext) => planBaselineImport([r], c).rows[0];

describe("planBaselineImport — doplnit", () => {
  it("doplní prázdná pole", () => {
    const r = plan1(
      row({
        action: "doplnit",
        assetTag: "900001",
        unitPrice: "100.00",
        inServiceDate: "2025-09-30",
        costCenter: "1010",
        glAccount: "501700",
        note: "původní místnost X",
      }),
      ctx([item({ id: 1, asset_tag: "900001" })])
    );
    expect(r.state).toBe("apply");
    expect(r.itemId).toBe(1);
    expect(r.conflicts).toEqual([]);
    expect(r.changes).toEqual({
      purchase_price: { from: null, to: "100.00" },
      in_service_date: { from: null, to: "2025-09-30" },
      cost_center: { from: null, to: "1010" },
      gl_account: { from: null, to: "501700" },
      origin_note: { from: null, to: "původní místnost X" },
    });
  });

  it("jinou neprázdnou cenu nepřepíše — konflikt, ostatní prázdná pole doplní", () => {
    const r = plan1(
      row({ action: "doplnit", assetTag: "900001", unitPrice: "120.00", glAccount: "501700" }),
      ctx([item({ id: 1, asset_tag: "900001", purchase_price: "100" })])
    );
    expect(r.state).toBe("apply");
    expect(r.changes).toEqual({ gl_account: { from: null, to: "501700" } });
    expect(r.conflicts[0]).toContain("Pořizovací cena");
    expect(r.conflicts[0]).toContain("v aplikaci");
    expect(r.conflicts[0]).toContain("v balíčku");
  });

  it("jen konflikty bez změn → conflict; stejné hodnoty → unchanged", () => {
    const c = ctx([item({ id: 1, asset_tag: "900001", purchase_price: "100.00", gl_account: "501700" })]);
    expect(plan1(row({ action: "doplnit", assetTag: "900001", unitPrice: "120" }), c).state).toBe("conflict");
    const same = plan1(row({ action: "doplnit", assetTag: "900001", unitPrice: "100.00", glAccount: "501700" }), c);
    expect(same.state).toBe("unchanged");
    expect(same.changes).toEqual({});
  });

  it("číslo páruje bez mezer a velikosti písmen", () => {
    const r = plan1(row({ action: "doplnit", assetTag: "ab 12", unitPrice: "1.00" }), ctx([item({ id: 5, asset_tag: "AB12" })]));
    expect(r.itemId).toBe(5);
    expect(r.state).toBe("apply");
  });

  it("vyřazená položka se nedoplňuje", () => {
    const r = plan1(
      row({ action: "doplnit", assetTag: "900001", unitPrice: "100.00" }),
      ctx([item({ id: 1, asset_tag: "900001", status: "vyřazeno" })])
    );
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toContain("Položka je vyřazená");
  });

  it("neexistující položka → conflict", () => {
    const r = plan1(row({ action: "doplnit", assetTag: "900009", unitPrice: "1.00" }), ctx([]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts[0]).toContain("900009");
  });
});

describe("planBaselineImport — umistit / presunout", () => {
  it("položka bez místnosti → place", () => {
    const r = plan1(
      row({ action: "umistit", assetTag: "900001", roomCode: "9001", date: "2026-09-30" }),
      ctx([item({ id: 1, asset_tag: "900001" })])
    );
    expect(r).toMatchObject({ state: "apply", moveKind: "place", roomId: 1, itemId: 1 });
    expect(r.changes).toEqual({ room_id: { from: null, to: 1 } });
  });

  it("presunout do stejné místnosti → unchanged", () => {
    const r = plan1(
      row({ action: "presunout", assetTag: "900001", roomCode: "9001", date: "2026-09-30" }),
      ctx([item({ id: 1, asset_tag: "900001", room_id: 1 })])
    );
    expect(r.state).toBe("unchanged");
    expect(r.moveKind).toBeNull();
  });

  it("presunout do jiné místnosti → move", () => {
    const r = plan1(
      row({ action: "presunout", assetTag: "900001", roomCode: "9002", date: "2026-09-30" }),
      ctx([item({ id: 1, asset_tag: "900001", room_id: 1 })])
    );
    expect(r).toMatchObject({ state: "apply", moveKind: "move", roomId: 2 });
  });

  it("umistit položky s jinou místností → conflict", () => {
    const r = plan1(
      row({ action: "umistit", assetTag: "900001", roomCode: "9002", date: "2026-09-30" }),
      ctx([item({ id: 1, asset_tag: "900001", room_id: 1 })])
    );
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toEqual(["Položka už je v místnosti 9001 – Testovací sklad"]);
  });

  it("neexistující nebo neaktivní místnost → conflict", () => {
    const c = ctx([item({ id: 1, asset_tag: "900001" })]);
    for (const code of ["9999", "9003"]) {
      const r = plan1(row({ action: "umistit", assetTag: "900001", roomCode: code, date: "2026-09-30" }), c);
      expect(r.state).toBe("conflict");
      expect(r.conflicts).toEqual([`Místnost s kódem ${code} v aplikaci není`]);
    }
  });

  it("vyřazená položka se nepřesouvá", () => {
    const r = plan1(
      row({ action: "presunout", assetTag: "900001", roomCode: "9002", date: "2026-09-30" }),
      ctx([item({ id: 1, asset_tag: "900001", room_id: 1, status: "vyřazeno" })])
    );
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toContain("Položka je vyřazená");
  });
});

describe("planBaselineImport — kusy", () => {
  const c = ctx([item({ id: 1, asset_tag: "900001", quantity: 4 })]);
  it("DB = původní ks → apply", () => {
    const r = plan1(row({ action: "kusy", assetTag: "900001", quantity: 6, oldQuantity: 4 }), c);
    expect(r.state).toBe("apply");
    expect(r.changes).toEqual({ quantity: { from: 4, to: 6 } });
  });
  it("DB = nové ks → unchanged", () => {
    expect(plan1(row({ action: "kusy", assetTag: "900001", quantity: 4, oldQuantity: 2 }), c).state).toBe("unchanged");
  });
  it("jiný počet → conflict", () => {
    const r = plan1(row({ action: "kusy", assetTag: "900001", quantity: 6, oldQuantity: 5 }), c);
    expect(r.state).toBe("conflict");
    expect(r.conflicts[0]).toContain("Počet kusů");
  });
});

describe("planBaselineImport — vyradit (Review Focus 4)", () => {
  const base = { action: "vyradit" as const, assetTag: "900001", date: "2026-09-30", reason: "nefunkční", document: "Protokol T" };

  it("aktivní položka → apply se stavem, datem, důvodem a dokladem", () => {
    const r = plan1(row(base), ctx([item({ id: 1, asset_tag: "900001" })]));
    expect(r.state).toBe("apply");
    expect(r.changes).toEqual({
      status: { from: "skladem", to: "vyřazeno" },
      disposed_at: { from: null, to: "2026-09-30" },
      disposal_reason: { from: null, to: "nefunkční" },
      disposal_document: { from: null, to: "Protokol T" },
    });
  });

  it("už vyřazená → unchanged", () => {
    const r = plan1(row(base), ctx([item({ id: 1, asset_tag: "900001", status: "vyřazeno", disposed_at: "2026-09-30" })]));
    expect(r.state).toBe("unchanged");
  });

  it("přiřazená držiteli → conflict", () => {
    const byAssignment = plan1(row(base), ctx([item({ id: 1, asset_tag: "900001", hasOpenAssignment: true })]));
    expect(byAssignment.state).toBe("conflict");
    expect(byAssignment.conflicts).toEqual(["Položka je přiřazená držiteli"]);
    const byStatus = plan1(row(base), ctx([item({ id: 1, asset_tag: "900001", status: "přiřazeno" })]));
    expect(byStatus.state).toBe("conflict");
    expect(byStatus.conflicts).toEqual(["Položka je přiřazená držiteli"]);
  });

  it("v servisu → conflict", () => {
    const r = plan1(row(base), ctx([item({ id: 1, asset_tag: "900001", status: "servis" })]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toEqual(["Položka je v servisu"]);
  });

  it("jiný počet kusů → conflict (částečné vyřazení se nedělá)", () => {
    const r = plan1(row({ ...base, quantity: 2 }), ctx([item({ id: 1, asset_tag: "900001", quantity: 3 })]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts[0]).toContain("Počet kusů");
    expect(plan1(row({ ...base, quantity: 3 }), ctx([item({ id: 1, asset_tag: "900001", quantity: 3 })])).state).toBe("apply");
  });

  it("jiný neprázdný důvod / doklad v aplikaci → conflict s názvem pole, nic se nepřepíše", () => {
    const r = plan1(
      row(base),
      ctx([item({ id: 1, asset_tag: "900001", disposal_reason: "jiný důvod", disposal_document: "Protokol X" })])
    );
    expect(r.state).toBe("conflict");
    expect(r.changes).toEqual({});
    expect(r.conflicts).toEqual([
      "Důvod vyřazení: v aplikaci jiný důvod, v balíčku nefunkční",
      "Doklad k vyřazení: v aplikaci Protokol X, v balíčku Protokol T",
    ]);
  });

  it("stejný důvod v aplikaci → bez změny pole; prázdný („  “) → doplní se se skutečnou starou hodnotou", () => {
    const r = plan1(
      row(base),
      ctx([item({ id: 1, asset_tag: "900001", disposal_reason: " nefunkční ", disposal_document: "  " })])
    );
    expect(r.state).toBe("apply");
    expect(r.changes.disposal_reason).toBeUndefined();
    expect(r.changes.disposal_document).toEqual({ from: "  ", to: "Protokol T" });
  });
});

describe("planBaselineImport — zalozit (Review Focus 1, 5)", () => {
  const base = {
    action: "zalozit" as const,
    source: "nalez:1",
    name: "Nalezená židle",
    category: "nabytek",
    quantity: 1,
  };

  it("bez čísla s řadou → apply se skupinou a místností", () => {
    const r = plan1(row({ ...base, roomCode: "9001", note: "nález z inventury" }), ctx([]));
    expect(r).toMatchObject({ state: "apply", itemId: null, categoryId: 7, roomId: 1, conflicts: [] });
    expect(r.changes.origin_note).toEqual({ from: null, to: "[import:nalez:1]\nnález z inventury" });
  });

  it("podruhé (položka se značkou existuje) → unchanged", () => {
    const r = plan1(
      row(base),
      ctx([item({ id: 42, asset_tag: "140000", origin_note: "[import:nalez:1]\nnález z inventury" })])
    );
    expect(r.state).toBe("unchanged");
    expect(r.itemId).toBe(42);
  });

  it("značka jiného zdroje ani text dál v poznámce se nepočítá", () => {
    const r = plan1(
      row(base),
      ctx([
        item({ id: 1, origin_note: "[import:nalez:10]" }),
        item({ id: 2, origin_note: "úvod\n[import:nalez:1]" }),
      ])
    );
    expect(r.state).toBe("apply");
  });

  it("bez nastavené řady → conflict", () => {
    const r = plan1(row(base), ctx([], { series: null }));
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toEqual(["Číselná řada inventárních čísel není nastavená"]);
  });

  it("číslo už existuje → conflict", () => {
    const r = plan1(row({ ...base, assetTag: "900001" }), ctx([item({ id: 1, asset_tag: "900001" })]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toEqual(["Inventární číslo už existuje"]);
  });

  it("ruční číslo v řadě od startu výš → conflict", () => {
    const r = plan1(row({ ...base, assetTag: "150000" }), ctx([]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts[0]).toContain("140000");
  });

  it("ruční číslo pod startem řady → apply (i bez řady, když je pod nejvyšším v DB)", () => {
    expect(plan1(row({ ...base, assetTag: "120000" }), ctx([])).state).toBe("apply");
    const noSeries = ctx([item({ id: 1, asset_tag: "130000" })], { series: null });
    expect(plan1(row({ ...base, assetTag: "120000" }), noSeries).state).toBe("apply");
    expect(plan1(row({ ...base, assetTag: "130001" }), noSeries).state).toBe("conflict");
  });

  it("bez řady počítá nejvyšší číslo i z kontextu (fond QR, jako POST /api/equipment)", () => {
    const withPool = ctx([item({ id: 1, asset_tag: "130000" })], { series: null, maxSeriesTagInDb: 135000 });
    expect(plan1(row({ ...base, assetTag: "132000" }), withPool).state).toBe("apply");
    expect(plan1(row({ ...base, assetTag: "135001" }), withPool).state).toBe("conflict");
    // Nižší hodnota z kontextu nesníží maximum z položek.
    const lower = ctx([item({ id: 1, asset_tag: "130000" })], { series: null, maxSeriesTagInDb: 110000 });
    expect(plan1(row({ ...base, assetTag: "130001" }), lower).state).toBe("conflict");
  });

  it("neexistující skupina → conflict", () => {
    const r = plan1(row({ ...base, category: "Letadla" }), ctx([]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toEqual(["Skupina Letadla v aplikaci není"]);
  });

  it("neexistující místnost → conflict", () => {
    const r = plan1(row({ ...base, roomCode: "9999" }), ctx([]));
    expect(r.state).toBe("conflict");
    expect(r.conflicts).toEqual(["Místnost s kódem 9999 v aplikaci není"]);
  });

  it("stejné číslo dvakrát v balíčku → druhý řádek conflict", () => {
    const p = planBaselineImport(
      [row({ ...base, source: "a", assetTag: "900005" }), row({ ...base, source: "b", assetTag: "900005", rowNumber: 3 })],
      ctx([])
    );
    expect(p.rows.map((r) => r.state)).toEqual(["apply", "conflict"]);
    expect(p.rows[1].conflicts[0]).toContain("víckrát");
  });
});

describe("planBaselineImport — rozhodnout a počty", () => {
  it("rozhodnout → decide; counts po akcích a stavech", () => {
    const p = planBaselineImport(
      [
        row({ action: "rozhodnout", source: "r:1", assetTag: "900001", note: "není moje" }),
        row({ action: "doplnit", source: "d:1", assetTag: "900001", unitPrice: "5.00" }),
        row({ action: "doplnit", source: "d:2", assetTag: "900404", unitPrice: "5.00" }),
      ],
      ctx([item({ id: 1, asset_tag: "900001" })])
    );
    expect(p.rows[0]).toMatchObject({ state: "decide", itemId: 1 });
    expect(p.counts.rozhodnout.decide).toBe(1);
    expect(p.counts.doplnit).toEqual({ apply: 1, unchanged: 0, conflict: 1, decide: 0 });
    expect(p.counts.zalozit).toEqual({ apply: 0, unchanged: 0, conflict: 0, decide: 0 });
    expect(p.totals).toBeDefined();
  });
});
