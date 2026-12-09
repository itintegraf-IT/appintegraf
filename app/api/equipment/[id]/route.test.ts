import { beforeEach, describe, expect, it, vi } from "vitest";

/** Detail položky přes API: `origin_note` (původ záznamu) vidí jen správa evidence. Vymyšlená data. */
const h = vi.hoisted(() => ({ canManage: false }));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "3" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canReadEquipment: vi.fn(async () => true),
  canWriteEquipment: vi.fn(async () => true),
  canAdministerEquipment: vi.fn(async () => false),
  canManageRegister: vi.fn(async () => h.canManage),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: {
      findUnique: vi.fn(async () => ({
        id: 11,
        name: "Židle testovací",
        category_id: 7,
        asset_tag: "900011",
        origin_note: "[import:test:1]\nZ původní evidence",
        location_history: [],
      })),
    },
  },
}));

import { GET } from "@/app/api/equipment/[id]/route";

function call() {
  return GET(new Request("http://x/api/equipment/11") as never, { params: Promise.resolve({ id: "11" }) });
}

beforeEach(() => {
  h.canManage = false;
});

describe("GET /api/equipment/[id] — původ záznamu", () => {
  it("bez správy evidence odpověď origin_note nenese", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ id: 11, name: "Židle testovací" });
    expect(data).not.toHaveProperty("origin_note");
  });

  it("správa evidence origin_note dostane", async () => {
    h.canManage = true;
    const data = await (await call()).json();
    expect(data.origin_note).toBe("[import:test:1]\nZ původní evidence");
  });
});
