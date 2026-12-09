import { describe, expect, it } from "vitest";
import { BASELINE_ACTIONS, type BaselineAction, type BaselinePlanRow, type BaselineRowState } from "./types";
import {
  appendPreviewFailure,
  BASELINE_ACTION_LABELS,
  BASELINE_STATE_LABELS,
  baselineRowReason,
  partiallyApplicableRows,
  defaultSelectedActions,
  notAppliedFileName,
  notAppliedRows,
  notAppliedSheetData,
  selectedRowNumbers,
  type BaselineCounts,
} from "./ui";

function row(rowNumber: number, action: BaselineAction, state: BaselineRowState, extra: Partial<BaselinePlanRow> = {}): BaselinePlanRow {
  return {
    rowNumber,
    action,
    source: `Z${rowNumber}`,
    assetTag: `T-${rowNumber}`,
    name: `Položka ${rowNumber}`,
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
    state,
    itemId: null,
    changes: {},
    conflicts: [],
    roomId: null,
    moveKind: null,
    categoryId: null,
    ...extra,
  };
}

function counts(apply: Partial<Record<BaselineAction, number>>): BaselineCounts {
  const out = {} as BaselineCounts;
  for (const a of BASELINE_ACTIONS) out[a] = { apply: apply[a] ?? 0, unchanged: 3, conflict: 1, decide: 0 };
  return out;
}

describe("české názvy", () => {
  it("má název pro každou akci a stav, žádný interní kód", () => {
    for (const a of BASELINE_ACTIONS) expect(BASELINE_ACTION_LABELS[a]).not.toBe(a);
    expect(BASELINE_ACTION_LABELS.kusy).toBe("Oprava kusů");
    expect(BASELINE_STATE_LABELS).toEqual({
      apply: "Provede se",
      unchanged: "Beze změny",
      conflict: "Konflikt",
      decide: "K rozhodnutí",
    });
  });
});

describe("výběr řádků po akcích", () => {
  it("výchozí výběr = akce s aspoň jedním řádkem Provede se", () => {
    expect([...defaultSelectedActions(counts({ doplnit: 2, vyradit: 1 }))].sort()).toEqual(["doplnit", "vyradit"]);
    expect(defaultSelectedActions(counts({})).size).toBe(0);
  });

  it("posílá jen řádky Provede se vybraných akcí, vzestupně", () => {
    const rows = [
      row(9, "doplnit", "apply"),
      row(4, "doplnit", "apply"),
      row(5, "doplnit", "conflict"),
      row(6, "vyradit", "apply"),
      row(7, "rozhodnout", "decide"),
    ];
    expect(selectedRowNumbers(rows, new Set<BaselineAction>(["doplnit", "rozhodnout"]))).toEqual([4, 9]);
    expect(selectedRowNumbers(rows, new Set<BaselineAction>())).toEqual([]);
  });
});

describe("důvod řádku", () => {
  it("konflikty z plánu, jinak důvod nebo poznámka z balíčku", () => {
    expect(baselineRowReason({ conflicts: ["A", "B"], reason: "x", note: null })).toBe("A; B");
    expect(baselineRowReason({ conflicts: [], reason: " Nejasný stav ", note: "n" })).toBe("Nejasný stav");
    expect(baselineRowReason({ conflicts: [], reason: null, note: "Poznámka" })).toBe("Poznámka");
    expect(baselineRowReason({ conflicts: [], reason: null, note: null })).toBe("");
  });
});

describe("neprovedené řádky ke stažení", () => {
  const preview = [row(3, "presunout", "apply"), row(8, "zalozit", "apply", { assetTag: null })];

  it("spojí přeskočené a částečné, doplní akci, číslo a název z náhledu", () => {
    const out = notAppliedRows(
      {
        skipped: [
          { rowNumber: 8, reason: "Inventární číslo už existuje" },
          { rowNumber: 42, reason: "Řádek v souboru není nebo má chybu" },
        ],
        partial: [{ rowNumber: 3, reason: "Částečně provedeno — X" }],
      },
      preview
    );
    expect(out).toEqual([
      { rowNumber: 3, action: "Přesun", assetTag: "T-3", name: "Položka 3", reason: "Částečně provedeno — X" },
      { rowNumber: 8, action: "Založení", assetTag: "", name: "Položka 8", reason: "Inventární číslo už existuje" },
      { rowNumber: 42, action: "", assetTag: "", name: "", reason: "Řádek v souboru není nebo má chybu" },
    ]);
  });

  it("list má hlavičku Řádek, Akce, Inv. číslo, Název, Důvod", () => {
    const data = notAppliedSheetData([{ rowNumber: 3, action: "Přesun", assetTag: "T-3", name: "N", reason: "D" }]);
    expect(data).toEqual([
      ["Řádek", "Akce", "Inv. číslo", "Název", "Důvod"],
      [3, "Přesun", "T-3", "N", "D"],
    ]);
  });

  it("název souboru podle balíčku", () => {
    expect(notAppliedFileName("balicek.XLSX")).toBe("balicek-neprovedene.xlsx");
    expect(notAppliedFileName(".xlsx")).toBe("prevzeti-stavu-neprovedene.xlsx");
  });
});

describe("náhled: řádky, které se provedou jen částečně", () => {
  it("jen Provede se s rozporem; konflikty a čisté řádky ne", () => {
    const rows = [
      row(2, "doplnit", "apply"),
      row(3, "doplnit", "apply", { conflicts: ["Pořizovací cena: v aplikaci 250,00 Kč, v balíčku 100,00 Kč"] }),
      row(4, "doplnit", "conflict", { conflicts: ["Středisko: v aplikaci 1010, v balíčku 2020"] }),
    ];
    expect(partiallyApplicableRows(rows).map((r) => r.rowNumber)).toEqual([3]);
    expect(baselineRowReason(partiallyApplicableRows(rows)[0])).toBe(
      "Pořizovací cena: v aplikaci 250,00 Kč, v balíčku 100,00 Kč"
    );
  });
});

describe("hláška po provedení, když se nový náhled nenačte", () => {
  it("ponechá výsledek provedení a chybu náhledu přidá jako druhý řádek", () => {
    const out = appendPreviewFailure({ tone: "success", text: "Provedeno řádků: 3." }, "Soubor se nepodařilo zpracovat.");
    expect(out).toEqual({
      tone: "warning",
      text: "Provedeno řádků: 3.",
      detail: "Nový náhled se nepodařilo načíst: Soubor se nepodařilo zpracovat.",
    });
  });

  it("chybová hláška provedení zůstane chybou", () => {
    const out = appendPreviewFailure({ tone: "error", text: "Odpověď serveru nedorazila." }, "Spojení se serverem selhalo.");
    expect(out).toMatchObject({ tone: "error", text: "Odpověď serveru nedorazila." });
    expect(out.detail).toContain("Spojení se serverem selhalo.");
  });

  it("bez předchozí hlášky je to jen chyba náhledu", () => {
    expect(appendPreviewFailure(null, "Náhled se nepodařilo načíst.")).toEqual({
      tone: "error",
      text: "Náhled se nepodařilo načíst.",
    });
  });
});
