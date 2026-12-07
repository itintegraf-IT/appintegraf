import { describe, expect, it } from "vitest";
import { campaignCloseBlocker, planCampaignInventories, type CampaignCategory } from "./inventory-campaign";

function cat(overrides: Partial<CampaignCategory> & { id: number }): CampaignCategory {
  return {
    name: `Skupina ${overrides.id}`,
    isActive: true,
    labelRequired: true,
    responsibleUserId: 100 + overrides.id,
    itemCount: 5,
    ...overrides,
  };
}

describe("planCampaignInventories", () => {
  it("aktivní skupina se štítky a zodpovědným → inventura skenem přidělená zodpovědnému", () => {
    expect(planCampaignInventories([cat({ id: 1, responsibleUserId: 7 })])).toEqual({
      inventories: [{ categoryId: 1, assignedUserId: 7, method: "scan" }],
      blockers: [],
    });
  });

  it("neaktivní skupina a skupina bez položek se vynechá", () => {
    const res = planCampaignInventories([
      cat({ id: 1, isActive: false }),
      cat({ id: 2, itemCount: 0 }),
      cat({ id: 3 }),
    ]);
    expect(res.inventories.map((i) => i.categoryId)).toEqual([3]);
    expect(res.blockers).toEqual([]);
  });

  it("skupina bez povinného štítku se inventarizuje dokladem", () => {
    const res = planCampaignInventories([cat({ id: 4, labelRequired: false, responsibleUserId: 9 })]);
    expect(res.inventories).toEqual([{ categoryId: 4, assignedUserId: 9, method: "document" }]);
  });

  it("skupina bez zodpovědného je v blockers, ne v inventories", () => {
    const res = planCampaignInventories([cat({ id: 5, name: "Stroje", responsibleUserId: null }), cat({ id: 6 })]);
    expect(res.blockers).toEqual([{ categoryId: 5, name: "Stroje" }]);
    expect(res.inventories.map((i) => i.categoryId)).toEqual([6]);
  });

  it("neaktivní nebo prázdná skupina bez zodpovědného spuštění neblokuje", () => {
    const res = planCampaignInventories([
      cat({ id: 7, isActive: false, responsibleUserId: null }),
      cat({ id: 8, itemCount: 0, responsibleUserId: null }),
    ]);
    expect(res).toEqual({ inventories: [], blockers: [] });
  });
});

describe("campaignCloseBlocker", () => {
  it("všechny inventury schválené → nic nebrání uzavření", () => {
    expect(campaignCloseBlocker(["approved", "approved"])).toBeNull();
  });

  it("odevzdaná, ale neschválená inventura uzavření blokuje", () => {
    const msg = campaignCloseBlocker(["approved", "submitted"]);
    expect(msg).toContain("neschválené");
    expect(msg).toContain("1");
  });

  it("rozpracované inventury se počítají také", () => {
    const msg = campaignCloseBlocker(["in_progress", "submitted", "approved", "in_progress"]);
    expect(msg).toContain("neschválené");
    expect(msg).toContain("3");
  });
});
