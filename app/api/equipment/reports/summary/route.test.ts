import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** Sestava s `format=full`: `origin_note` položek vidí jen správa evidence. Vymyšlená data. */
const h = vi.hoisted(() => ({ canManage: false }));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "3" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canReadEquipment: vi.fn(async () => true),
  canManageRegister: vi.fn(async () => h.canManage),
  getAccessibleCategoryIds: vi.fn(async () => null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: {
      findMany: vi.fn(async () => [
        {
          id: 41,
          name: "Lampa testovací",
          category_id: 7,
          purchase_price: "100.00",
          origin_note: "[import:test:4]\nZ původní evidence",
          equipment_categories: { name: "Nábytek", code: "NAB" },
          equipment_rooms: null,
        },
      ]),
      count: vi.fn(async () => 0),
    },
  },
}));

import { GET } from "@/app/api/equipment/reports/summary/route";

async function summary() {
  const res = await GET(new NextRequest("http://x/api/equipment/reports/summary?format=full"));
  expect(res.status).toBe(200);
  return (await res.json()) as { count: number; items: Record<string, unknown>[] };
}

beforeEach(() => {
  h.canManage = false;
});

describe("GET /api/equipment/reports/summary?format=full — původ záznamu", () => {
  it("bez správy evidence položky sestavy origin_note nenesou", async () => {
    const data = await summary();
    expect(data.count).toBe(1);
    expect(data.items[0]).toMatchObject({ id: 41, name: "Lampa testovací" });
    expect(data.items[0]).not.toHaveProperty("origin_note");
  });

  it("správa evidence origin_note v sestavě dostane", async () => {
    h.canManage = true;
    const data = await summary();
    expect(data.items[0].origin_note).toBe("[import:test:4]\nZ původní evidence");
  });
});
