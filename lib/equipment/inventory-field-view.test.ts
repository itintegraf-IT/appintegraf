import { describe, expect, it } from "vitest";
import {
  canAssignRoom,
  canMoveToFoundRoom,
  differenceLabel,
  fieldCounters,
  fieldLineLabel,
  groupLinesByRoom,
  isDifference,
  needsCount,
  needsExplanation,
  scanFeedback,
  searchMissingLines,
  type FieldViewLine,
} from "./inventory-field-view";

let nextId = 1;
function line(over: Partial<FieldViewLine> = {}): FieldViewLine {
  const id = nextId++;
  return {
    id,
    itemId: 1000 + id,
    name: `Položka ${id}`,
    assetTag: String(100000 + id),
    photoUrl: null,
    status: "missing",
    foundMethod: null,
    expectedRoomId: 1,
    expectedRoomName: "Kancelář",
    foundRoomId: null,
    foundRoomName: null,
    itemRoomId: 1,
    expectedQty: 1,
    countedQty: null,
    isCounted: false,
    explanation: null,
    proposedAction: null,
    note: null,
    ...over,
  };
}

describe("fieldLineLabel", () => {
  it("používá české popisky stavů", () => {
    expect(fieldLineLabel({ status: "missing", foundMethod: null })).toEqual({ label: "Chybí", tone: "danger" });
    expect(fieldLineLabel({ status: "found", foundMethod: "scan" }).label).toBe("Nalezeno");
    expect(fieldLineLabel({ status: "found", foundMethod: "manual" }).label).toBe("Nalezeno");
    expect(fieldLineLabel({ status: "found", foundMethod: "document" }).label).toBe("Ověřeno dokladem");
    expect(fieldLineLabel({ status: "unexpected", foundMethod: "scan" }).label).toBe("Nalezeno jinde");
    expect(fieldLineLabel({ status: "extra", foundMethod: "scan" }).label).toBe("Navíc");
  });

  it("neznámý kód nezobrazí syrově", () => {
    expect(fieldLineLabel({ status: "completed", foundMethod: null }).label).toBe("Neznámý stav");
  });
});

describe("groupLinesByRoom", () => {
  it("seskupí podle očekávané místnosti, řadí česky a Bez místnosti dává na konec", () => {
    const groups = groupLinesByRoom([
      line({ expectedRoomId: null, expectedRoomName: null }),
      line({ expectedRoomId: 2, expectedRoomName: "Čajovna" }),
      line({ expectedRoomId: 3, expectedRoomName: "Dílna", status: "found" }),
      line({ expectedRoomId: 2, expectedRoomName: "Čajovna", status: "unexpected" }),
      line({ expectedRoomId: 4, expectedRoomName: "Archiv" }),
    ]);
    expect(groups.map((g) => g.roomName)).toEqual(["Archiv", "Čajovna", "Dílna", "Bez místnosti"]);
    const cajovna = groups[1];
    expect(cajovna).toMatchObject({ roomId: 2, total: 2, remaining: 1 });
    expect(groups[2]).toMatchObject({ total: 1, remaining: 0 });
  });

  it("řádky navíc mezi očekávané nepočítá", () => {
    const groups = groupLinesByRoom([line(), line({ status: "extra", expectedRoomId: 1 })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].total).toBe(1);
  });
});

describe("fieldCounters", () => {
  it("nalezeno z očekávaných včetně nalezeno jinde, navíc zvlášť, hotové místnosti", () => {
    const counters = fieldCounters([
      line({ status: "found" }),
      line({ status: "unexpected" }),
      line({ status: "missing", expectedRoomId: 2, expectedRoomName: "Sklad" }),
      line({ status: "extra" }),
      line({ status: "missing", expectedRoomId: null, expectedRoomName: null }),
    ]);
    expect(counters).toEqual({ found: 2, expected: 4, remaining: 2, extra: 1, roomsDone: 1, roomsTotal: 2 });
  });
});

describe("rozdíly", () => {
  it("chybí, nalezeno jinde, navíc a jiný počet jsou rozdíly; nalezeno ne", () => {
    expect(isDifference(line({ status: "missing" }))).toBe(true);
    expect(isDifference(line({ status: "unexpected" }))).toBe(true);
    expect(isDifference(line({ status: "extra" }))).toBe(true);
    expect(isDifference(line({ status: "found" }))).toBe(false);
    const counted = line({ status: "found", expectedQty: 5, countedQty: 4, isCounted: true });
    expect(isDifference(counted)).toBe(true);
    expect(differenceLabel(counted)).toBe("Jiný počet");
    expect(isDifference(line({ status: "found", expectedQty: 5, countedQty: 5 }))).toBe(false);
  });

  it("vysvětlení je povinné jen u chybějících", () => {
    expect(needsExplanation(line({ status: "missing" }))).toBe(true);
    expect(needsExplanation(line({ status: "missing", explanation: "  " }))).toBe(true);
    expect(needsExplanation(line({ status: "missing", explanation: "Prodáno" }))).toBe(false);
    expect(needsExplanation(line({ status: "unexpected" }))).toBe(false);
  });
});

describe("akce u řádku", () => {
  it("Zapsat místnost jen u nalezené položky bez místnosti se zjištěnou místností", () => {
    expect(canAssignRoom(line({ status: "found", itemRoomId: null, foundRoomId: 5 }))).toBe(true);
    expect(canAssignRoom(line({ status: "found", itemRoomId: null, foundRoomId: null }))).toBe(false);
    expect(canAssignRoom(line({ status: "found", itemRoomId: 1, foundRoomId: 5 }))).toBe(false);
    expect(canAssignRoom(line({ status: "missing", itemRoomId: null, foundRoomId: 5 }))).toBe(false);
  });

  it("Přesunout jen u nalezeno jinde, dokud položka není ve zjištěné místnosti", () => {
    expect(canMoveToFoundRoom(line({ status: "unexpected", itemRoomId: 1, foundRoomId: 2 }))).toBe(true);
    expect(canMoveToFoundRoom(line({ status: "unexpected", itemRoomId: 2, foundRoomId: 2 }))).toBe(false);
    expect(canMoveToFoundRoom(line({ status: "found", itemRoomId: 1, foundRoomId: 2 }))).toBe(false);
  });
});

describe("searchMissingLines", () => {
  it("hledá jen chybějící podle názvu bez diakritiky nebo inventárního čísla", () => {
    const a = line({ name: "Židle kancelářská", assetTag: "100777" });
    const b = line({ name: "Stůl", assetTag: "200888" });
    const c = line({ name: "Židle jídelní", status: "found" });
    expect(searchMissingLines([a, b, c], "zidle")).toEqual([a]);
    expect(searchMissingLines([a, b, c], "2008")).toEqual([b]);
    expect(searchMissingLines([a, b, c], "")).toEqual([a, b]);
  });
});

describe("hlášky skenu", () => {
  const l = { name: "Monitor", status: "found", expectedRoomName: "Sklad", foundRoomName: "Kancelář" };

  it("rozliší nalezeno, nalezeno jinde, navíc, už zjištěno a jinou skupinu", () => {
    expect(scanFeedback({ decision: "found", line: l })).toEqual({ tone: "success", text: "Nalezeno: Monitor" });
    expect(scanFeedback({ decision: "found_elsewhere", line: { ...l, status: "unexpected" } })).toMatchObject({
      tone: "warning",
    });
    expect(scanFeedback({ decision: "found_elsewhere", line: l }).text).toContain("Sklad");
    expect(scanFeedback({ decision: "extra", line: l }).text).toContain("Navíc");
    expect(scanFeedback({ decision: "already", line: l }).text).toBe("Už zjištěno: Monitor (Nalezeno). Nic se nezměnilo.");
    expect(scanFeedback({ decision: "other_category", categoryName: "Auta", responsibleName: "Jan Novák" }).text).toBe(
      "Položka patří do skupiny Auta (zodpovědný Jan Novák). Nic se nezapsalo."
    );
    expect(scanFeedback({ decision: "found_no_room", line: l }).text).toContain("nemá místnost");
  });
});

describe("needsCount (Zbývá spočítat)", () => {
  it("počítaná položka nalezená skenem / ručně bez počtu → zbývá spočítat, je mezi rozdíly", () => {
    for (const [status, foundMethod] of [["found", "scan"], ["unexpected", "manual"], ["extra", "scan"]] as const) {
      const l = line({ status, foundMethod, isCounted: true, expectedQty: 50, countedQty: null });
      expect(needsCount(l)).toBe(true);
      expect(isDifference(l)).toBe(true);
    }
    expect(differenceLabel(line({ status: "found", foundMethod: "scan", isCounted: true, expectedQty: 50 }))).toBe(
      "Zbývá spočítat"
    );
  });

  it("se zadaným počtem, kusová, chybějící nebo ověřená dokladem → ne", () => {
    expect(needsCount(line({ status: "found", foundMethod: "scan", isCounted: true, expectedQty: 5, countedQty: 5 }))).toBe(false);
    expect(needsCount(line({ status: "found", foundMethod: "scan", isCounted: false }))).toBe(false);
    expect(needsCount(line({ status: "missing", isCounted: true, expectedQty: 5 }))).toBe(false);
    expect(needsCount(line({ status: "found", foundMethod: "document", isCounted: true, expectedQty: 5 }))).toBe(false);
  });
});
