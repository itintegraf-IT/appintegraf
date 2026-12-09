import { beforeEach, describe, expect, it, vi } from "vitest";

/** Detail místnosti přes API: `origin_note` položek vidí jen správa evidence. Vymyšlená data. */
const h = vi.hoisted(() => ({ canManage: false }));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "3" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canReadEquipment: vi.fn(async () => true),
  canAdministerEquipment: vi.fn(async () => false),
  canManageRegister: vi.fn(async () => h.canManage),
  getAccessibleCategoryIds: vi.fn(async () => null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_rooms: {
      findUnique: vi.fn(async () => ({ id: 4, name: "Kancelář test", code: "T-01", polygon_json: null })),
    },
    equipment_items: {
      findMany: vi.fn(async () => [
        {
          id: 31,
          name: "Skříň testovací",
          category_id: 7,
          room_id: 4,
          origin_note: "[import:test:3]\nZ původní evidence",
          equipment_categories: { id: 7, name: "Nábytek" },
        },
      ]),
    },
  },
}));

import { GET } from "@/app/api/equipment/rooms/[id]/route";

async function room() {
  const res = await GET(new Request("http://x/api/equipment/rooms/4") as never, {
    params: Promise.resolve({ id: "4" }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { items: Record<string, unknown>[]; can_manage_register: boolean };
}

beforeEach(() => {
  h.canManage = false;
});

describe("GET /api/equipment/rooms/[id] — původ záznamu položek", () => {
  it("bez správy evidence položky místnosti origin_note nenesou", async () => {
    const data = await room();
    expect(data).toMatchObject({ id: 4, code: "T-01", can_manage_register: false });
    expect(data.items[0]).toMatchObject({ id: 31, name: "Skříň testovací" });
    expect(data.items[0]).not.toHaveProperty("origin_note");
  });

  it("správa evidence origin_note u položek místnosti dostane", async () => {
    h.canManage = true;
    const data = await room();
    expect(data.can_manage_register).toBe(true);
    expect(data.items[0].origin_note).toBe("[import:test:3]\nZ původní evidence");
  });
});
