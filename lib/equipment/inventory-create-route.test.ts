import { beforeEach, describe, expect, it, vi } from "vitest";

// 1 = správa evidence (Editor Majetku), 2 = zodpovědná osoba skupiny 3 bez úrovně Editor.
const EDITOR = 1;
const RESPONSIBLE = 2;
let currentUser = EDITOR;

const h = vi.hoisted(() => {
  const state = {
    activeCampaign: null as { id: number; name: string } | null,
    /** Inventury skupin probíhající inventarizace (scope_id → id). */
    campaignInventories: [] as { id: number; scope_id: number }[],
    existingInProgress: null as { id: number; campaign_id: number | null } | null,
  };
  const inventoriesCreate = vi.fn(async () => ({ id: 9 }));
  const tx = {
    $queryRaw: vi.fn(async () => [{ is_active: 1 }]),
    equipment_inventory_campaigns: { findFirst: vi.fn(async () => state.activeCampaign) },
    equipment_inventories: {
      findFirst: vi.fn(async (a: { where: { campaign_id?: number; scope_id?: number | null } }) => {
        if (a.where.campaign_id !== undefined) {
          const hit = state.campaignInventories.find((i) => i.scope_id === a.where.scope_id);
          return hit ? { id: hit.id } : null;
        }
        return state.existingInProgress;
      }),
      create: inventoriesCreate,
    },
    equipment_items: { findMany: vi.fn(async () => []) },
    equipment_inventory_lines: { createMany: vi.fn(async () => ({ count: 0 })) },
  };
  const transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  return { state, tx, transaction, inventoriesCreate };
});
const { state, transaction, inventoriesCreate } = h;

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: String(currentUser) } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async () => false),
  canManageRegister: vi.fn(async (userId: number) => userId === EDITOR),
  canReadEquipment: vi.fn(async () => true),
  // Zodpovědná osoba zapisuje do své skupiny 3 (a „do některé skupiny“ bez id).
  canWriteEquipment: vi.fn(async (userId: number, categoryId?: number) =>
    userId === EDITOR ? true : categoryId === undefined || categoryId === 3
  ),
  getAccessibleCategoryIds: vi.fn(async (userId: number) => (userId === EDITOR ? null : [3])),
}));
vi.mock("@/lib/equipment/audit", () => ({ logEquipmentAuditSafe: vi.fn(async () => undefined) }));
vi.mock("@/lib/db", () => ({
  prisma: { $transaction: (fn: (t: typeof h.tx) => Promise<unknown>) => h.transaction(fn) },
}));

import { POST } from "@/app/api/equipment/inventories/route";

const create = (body: unknown) =>
  POST(new Request("http://x/api/equipment/inventories", { method: "POST", body: JSON.stringify(body) }) as never);

beforeEach(() => {
  currentUser = EDITOR;
  state.activeCampaign = null;
  state.campaignInventories = [];
  state.existingInProgress = null;
  transaction.mockClear();
  inventoriesCreate.mockClear();
});

describe("POST /api/equipment/inventories — kdo zakládá inventuru", () => {
  it("správa evidence založí inventuru místnosti", async () => {
    const res = await create({ scope_type: "room", scope_id: 80 });
    expect(res.status).toBe(201);
  });

  it("zodpovědná osoba skupiny inventuru místnosti nezaloží (neúplný seznam by blokoval ostatní)", async () => {
    currentUser = RESPONSIBLE;
    const res = await create({ scope_type: "room", scope_id: 80 });
    expect(res.status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("zodpovědná osoba založí inventuru své skupiny", async () => {
    currentUser = RESPONSIBLE;
    const res = await create({ scope_type: "category", scope_id: 3 });
    expect(res.status).toBe(201);
  });
});

describe("POST /api/equipment/inventories — během inventarizace", () => {
  beforeEach(() => {
    state.activeCampaign = { id: 5, name: "Inventarizace 2026" };
    state.campaignInventories = [{ id: 501, scope_id: 3 }];
  });

  it("inventura skupiny → 409 s odkazem na inventuru skupiny v inventarizaci, nic se nezaloží", async () => {
    currentUser = RESPONSIBLE;
    const res = await create({ scope_type: "category", scope_id: 3 });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "Probíhá inventarizace „Inventarizace 2026“ — inventura této skupiny se dělá v ní.",
      existingId: 501,
      campaignInventory: true,
    });
    expect(inventoriesCreate).not.toHaveBeenCalled();
  });

  it("skupina, která v inventarizaci inventuru nemá → 409 bez existingId", async () => {
    const res = await create({ scope_type: "category", scope_id: 4 });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "Probíhá inventarizace „Inventarizace 2026“ — během ní nelze zakládat inventury skupin ani celé firmy.",
    });
    expect(inventoriesCreate).not.toHaveBeenCalled();
  });

  it("celá firma → 409, nic se nezaloží", async () => {
    const { canAdministerEquipment } = await import("@/lib/equipment/access");
    vi.mocked(canAdministerEquipment).mockResolvedValueOnce(true);
    const res = await create({ scope_type: "all" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Probíhá inventarizace");
    expect(inventoriesCreate).not.toHaveBeenCalled();
  });

  it("inventura místnosti jde i během inventarizace", async () => {
    const res = await create({ scope_type: "room", scope_id: 80 });
    expect(res.status).toBe(201);
  });
});

describe("POST /api/equipment/inventories — probíhající inventura stejného rozsahu", () => {
  it("409 s existingId; u inventury z inventarizace i příznak campaignInventory", async () => {
    state.existingInProgress = { id: 42, campaign_id: null };
    const legacy = await create({ scope_type: "category", scope_id: 3 });
    expect(legacy.status).toBe(409);
    expect(await legacy.json()).toEqual({ error: "Pro tento rozsah už probíhá inventura.", existingId: 42 });

    state.existingInProgress = { id: 501, campaign_id: 5 };
    const fromCampaign = await create({ scope_type: "category", scope_id: 3 });
    expect(await fromCampaign.json()).toMatchObject({ existingId: 501, campaignInventory: true });
  });
});
