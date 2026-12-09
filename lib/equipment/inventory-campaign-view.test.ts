import { describe, expect, it } from "vitest";
import {
  campaignActions,
  campaignProgress,
  campaignReportsApproved,
  campaignStatusLabel,
  defaultAsOfDate,
  formatAsOfDate,
  formatMoment,
  groupInventoryStatusLabel,
  groupLineCounters,
  groupRowActions,
  inventoryMethodLabel,
  parseStartConflict,
  reportLinks,
} from "./inventory-campaign-view";

describe("popisky stavů", () => {
  it("inventarizace česky, nikdy interní kód", () => {
    expect(campaignStatusLabel("draft").label).toBe("Připravená");
    expect(campaignStatusLabel("active").label).toBe("Probíhá");
    expect(campaignStatusLabel("closed")).toEqual({ label: "Uzavřená", tone: "success" });
    expect(campaignStatusLabel("weird").label).toBe("Neznámý stav");
  });

  it("inventura skupiny česky, nikdy interní kód", () => {
    expect(groupInventoryStatusLabel("in_progress").label).toBe("Probíhá");
    expect(groupInventoryStatusLabel("submitted")).toEqual({ label: "Odevzdaná", tone: "warning" });
    expect(groupInventoryStatusLabel("approved")).toEqual({ label: "Schválená", tone: "success" });
    expect(groupInventoryStatusLabel("completed").label).toBe("Neznámý stav");
  });

  it("způsob zjištění", () => {
    expect(inventoryMethodLabel("scan")).toBe("Fyzicky skenem");
    expect(inventoryMethodLabel("document")).toBe("Dokladem");
  });
});

describe("groupRowActions", () => {
  it("schválit a vrátit jde jen odevzdanou inventuru v probíhající inventarizaci", () => {
    expect(groupRowActions("submitted", "active")).toEqual({ canApprove: true, canReturn: true });
    for (const status of ["in_progress", "approved", "completed"]) {
      expect(groupRowActions(status, "active")).toEqual({ canApprove: false, canReturn: false });
    }
    expect(groupRowActions("submitted", "closed")).toEqual({ canApprove: false, canReturn: false });
  });
});

describe("campaignActions", () => {
  it("připravenou jde jen spustit", () => {
    expect(campaignActions("draft", [])).toEqual({ canStart: true, canClose: false, closeBlocker: null });
  });

  it("probíhající jde uzavřít, až je vše schválené", () => {
    expect(campaignActions("active", ["approved", "approved"])).toEqual({
      canStart: false,
      canClose: true,
      closeBlocker: null,
    });
    const blocked = campaignActions("active", ["approved", "submitted", "in_progress"]);
    expect(blocked.canClose).toBe(false);
    expect(blocked.closeBlocker).toContain("neschválené: 2");
  });

  it("uzavřená nemá žádnou akci", () => {
    expect(campaignActions("closed", ["approved"])).toEqual({ canStart: false, canClose: false, closeBlocker: null });
  });
});

describe("campaignProgress", () => {
  it("počítá inventury skupin podle stavu", () => {
    expect(campaignProgress(["in_progress", "submitted", "approved", "approved"])).toEqual({
      total: 4,
      inProgress: 1,
      submitted: 1,
      approved: 2,
    });
  });
});

describe("groupLineCounters", () => {
  const line = (line_status: string, expected_qty: number | null = 1, counted_qty: number | null = null) => ({
    line_status,
    expected_qty,
    counted_qty,
  });

  it("nalezeno z očekávaných, navíc se do očekávaných nepočítá", () => {
    const c = groupLineCounters([line("found"), line("unexpected"), line("missing"), line("extra", null)]);
    expect(c.found).toBe(2);
    expect(c.expected).toBe(3);
  });

  it("rozdíly = chybí, nalezeno jinde, navíc a jiný počet", () => {
    const c = groupLineCounters([
      line("found"),
      line("found", 5, 5),
      line("found", 5, 3),
      line("missing"),
      line("unexpected"),
      line("extra", null),
    ]);
    expect(c.differences).toBe(4);
  });

  it("počítaná položka nalezená bez počtu je rozdíl (Zbývá spočítat), stejně jako na záložce Rozdíly", () => {
    const uncounted = { line_status: "found", expected_qty: 50, counted_qty: null, found_method: "scan", item_quantity: 50 };
    expect(groupLineCounters([uncounted]).differences).toBe(1);
    expect(groupLineCounters([{ ...uncounted, counted_qty: 50 }]).differences).toBe(0);
  });
});

describe("reportLinks", () => {
  it("odkazy na soupis a rozdíly skupiny podle kontraktu reportů", () => {
    expect(reportLinks("inventory", 7, true)).toEqual([
      { href: "/api/equipment/inventories/7/report?kind=soupis&format=pdf", label: "Soupis PDF" },
      { href: "/api/equipment/inventories/7/report?kind=soupis&format=xlsx", label: "Soupis XLSX" },
      { href: "/api/equipment/inventories/7/report?kind=rozdily&format=pdf", label: "Rozdíly PDF" },
      { href: "/api/equipment/inventories/7/report?kind=rozdily&format=xlsx", label: "Rozdíly XLSX" },
    ]);
  });

  it("souhrn za inventarizaci; před schválením náhled", () => {
    const links = reportLinks("campaign", 3, false);
    expect(links[0]).toEqual({
      href: "/api/equipment/inventory-campaigns/3/report?kind=soupis&format=pdf",
      label: "Soupis PDF (náhled)",
    });
    expect(links.every((l) => l.label.endsWith("(náhled)"))).toBe(true);
  });

  it("souhrn je finální, až když je schválené vše", () => {
    expect(campaignReportsApproved([])).toBe(false);
    expect(campaignReportsApproved(["approved", "submitted"])).toBe(false);
    expect(campaignReportsApproved(["approved", "approved"])).toBe(true);
  });
});

describe("defaultAsOfDate", () => {
  it("navrhne 31. 12. aktuálního roku", () => {
    expect(defaultAsOfDate(new Date(2026, 11, 8))).toBe("2026-12-31");
    expect(defaultAsOfDate(new Date(2027, 0, 2))).toBe("2027-12-31");
  });
});

describe("formátování dat", () => {
  it("k datu bez posunu časového pásma", () => {
    expect(formatAsOfDate("2026-12-31")).toBe("31. 12. 2026");
    expect(formatAsOfDate("2027-01-05")).toBe("5. 1. 2027");
  });

  it("okamžik v pražském čase, prázdný → null", () => {
    expect(formatMoment("2026-12-31T23:30:00.000Z")).toMatch(/^1\. 1\. 2027\s+0?0:30$/);
    expect(formatMoment(null)).toBeNull();
    expect(formatMoment("nesmysl")).toBeNull();
  });
});

describe("parseStartConflict", () => {
  it("vytáhne skupiny bez zodpovědné osoby", () => {
    expect(
      parseStartConflict(
        {
          error: "Inventarizaci nelze spustit — některé skupiny nemají zodpovědnou osobu.",
          blockers: [{ categoryId: 2, name: "Stroje" }, { categoryId: "x" }, null],
        },
        "Chyba"
      )
    ).toEqual({
      error: "Inventarizaci nelze spustit — některé skupiny nemají zodpovědnou osobu.",
      blockers: [{ categoryId: 2, name: "Stroje" }],
      existingId: null,
    });
  });

  it("jiná probíhající inventarizace nese existingId; neplatná odpověď → záložní text", () => {
    expect(parseStartConflict({ error: "Už probíhá jiná", existingId: 4 }, "Chyba").existingId).toBe(4);
    expect(parseStartConflict(null, "Chyba")).toEqual({ error: "Chyba", blockers: [], existingId: null });
  });
});
