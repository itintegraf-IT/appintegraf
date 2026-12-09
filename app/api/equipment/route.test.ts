import { beforeEach, describe, expect, it, vi } from "vitest";

/** Seznam položek přes API: `origin_note` (původ záznamu) vidí jen správa evidence. Vymyšlená data. */
const h = vi.hoisted(() => ({ canManage: false }));

const ITEM = {
  id: 21,
  name: "Stůl testovací",
  category_id: 7,
  asset_tag: "900021",
  origin_note: "[import:test:2]\nZ původní evidence",
  equipment_categories: { id: 7, name: "Nábytek" },
  equipment_rooms: null,
};

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "3" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canReadEquipment: vi.fn(async () => true),
  canWriteEquipment: vi.fn(async () => true),
  canManageRegister: vi.fn(async () => h.canManage),
  getAccessibleCategoryIds: vi.fn(async () => null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: { findMany: vi.fn(async () => [{ ...ITEM }]) },
    equipment_assignments: {
      findMany: vi.fn(async () => [{ id: 5, equipment_items: { ...ITEM } }]),
    },
  },
}));

import { GET } from "@/app/api/equipment/route";

async function list(query = "") {
  const res = await GET(new Request(`http://x/api/equipment${query}`) as never);
  expect(res.status).toBe(200);
  return (await res.json()) as { equipment: Record<string, unknown>[] };
}

beforeEach(() => {
  h.canManage = false;
});

describe("GET /api/equipment — původ záznamu", () => {
  it("bez správy evidence položky seznamu origin_note nenesou", async () => {
    const { equipment } = await list();
    expect(equipment).toHaveLength(1);
    expect(equipment[0]).toMatchObject({ id: 21, name: "Stůl testovací", equipment_categories: { name: "Nábytek" } });
    expect(equipment[0]).not.toHaveProperty("origin_note");
  });

  it("bez správy evidence ani „moje“ položky origin_note nenesou", async () => {
    const { equipment } = await list("?scope=mine");
    expect(equipment[0]).toMatchObject({ id: 21, assignment_id: 5 });
    expect(equipment[0]).not.toHaveProperty("origin_note");
  });

  it("správa evidence origin_note v seznamu dostane", async () => {
    h.canManage = true;
    const { equipment } = await list();
    expect(equipment[0].origin_note).toBe("[import:test:2]\nZ původní evidence");
  });

  it("správa evidence origin_note dostane i u „mých“ položek", async () => {
    h.canManage = true;
    const { equipment } = await list("?scope=mine");
    expect(equipment[0]).toMatchObject({ assignment_id: 5, origin_note: "[import:test:2]\nZ původní evidence" });
  });
});
