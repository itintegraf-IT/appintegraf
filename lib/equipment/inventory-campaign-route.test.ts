import { beforeEach, describe, expect, it, vi } from "vitest";

// 1 = správa evidence (Editor Majetku), 2 = běžný uživatel bez správy evidence.
const EDITOR = 1;
const OTHER = 2;

type CategoryRow = {
  id: number;
  name: string;
  is_active: boolean | null;
  label_required: boolean;
  responsible_user_id: number | null;
};
type ItemRow = { id: number; category_id: number; room_id: number | null; quantity: number };

const h = vi.hoisted(() => {
  const state = {
    currentUser: 1,
    campaign: null as { id: number; name: string; status: string } | null,
    otherActive: null as { id: number } | null,
    categories: [] as CategoryRow[],
    items: [] as ItemRow[],
    legacyInProgress: null as { id: number } | null,
    campaignInventoryStatuses: [] as string[],
    activeUsers: [10] as number[],
    legacyInventory: null as Record<string, unknown> | null,
    nextInventoryId: 500,
  };
  const inventoriesCreate = vi.fn(async (args: { data: Record<string, unknown> }) => ({
    id: state.nextInventoryId++,
    ...args.data,
  }));
  const linesCreateMany = vi.fn(async (args: { data: unknown[] }) => ({ count: args.data.length }));
  const campaignsUpdate = vi.fn(async () => ({}));
  const campaignsCreate = vi.fn(async () => ({ id: 77 }));
  const tx = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join("?");
      if (sql.includes("equipment_inventory_campaigns")) return state.campaign ? [state.campaign] : [];
      return [];
    }),
    equipment_categories: { findMany: vi.fn(async () => state.categories) },
    equipment_items: { findMany: vi.fn(async () => state.items) },
    equipment_inventory_campaigns: {
      findFirst: vi.fn(async () => state.otherActive),
      create: campaignsCreate,
      update: campaignsUpdate,
    },
    equipment_inventories: {
      findFirst: vi.fn(async () => state.legacyInProgress),
      findMany: vi.fn(async () => state.campaignInventoryStatuses.map((status) => ({ status }))),
      create: inventoriesCreate,
    },
    equipment_inventory_lines: { createMany: linesCreateMany },
    users: {
      findFirst: vi.fn(async (args: { where: { id: number } }) =>
        state.activeUsers.includes(args.where.id) ? { id: args.where.id } : null
      ),
    },
  };
  const audit = vi.fn<(params: unknown, db?: unknown) => Promise<void>>(async () => undefined);
  const transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  return { state, tx, audit, transaction, inventoriesCreate, linesCreateMany, campaignsUpdate, campaignsCreate };
});
const { state, tx, audit, transaction, inventoriesCreate, linesCreateMany, campaignsUpdate, campaignsCreate } = h;

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: String(h.state.currentUser) } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async () => false),
  canManageRegister: vi.fn(async (userId: number) => userId === 1),
  canReadEquipment: vi.fn(async () => true),
  canWriteEquipment: vi.fn(async () => true),
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: (p: unknown, db?: unknown) => h.audit(p, db),
  logEquipmentAuditSafe: (p: unknown) => h.audit(p),
}));
vi.mock("@/lib/equipment/scan-resolve", () => ({ resolveScanCode: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: {
    ...h.tx,
    equipment_inventories: {
      ...h.tx.equipment_inventories,
      findUnique: vi.fn(async () => h.state.legacyInventory),
    },
    $transaction: (fn: (t: typeof h.tx) => Promise<unknown>) => h.transaction(fn),
  },
}));

import { POST as createCampaign } from "@/app/api/equipment/inventory-campaigns/route";
import { POST as campaignAction } from "@/app/api/equipment/inventory-campaigns/[id]/route";
import { POST as legacyInventoryAction } from "@/app/api/equipment/inventories/[id]/route";

const create = (body: unknown) =>
  createCampaign(
    new Request("http://x/api/equipment/inventory-campaigns", { method: "POST", body: JSON.stringify(body) }) as never
  );
const act = (id: number, action: string) =>
  campaignAction(
    new Request(`http://x/api/equipment/inventory-campaigns/${id}`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }) as never,
    { params: Promise.resolve({ id: String(id) }) }
  );

const validBody = { name: "Inventarizace 2026", asOfDate: "2026-12-31", managerUserId: 10 };

const cat = (id: number, extra: Partial<CategoryRow> = {}): CategoryRow => ({
  id,
  name: `Skupina ${id}`,
  is_active: true,
  label_required: true,
  responsible_user_id: 20 + id,
  ...extra,
});

beforeEach(() => {
  state.currentUser = EDITOR;
  state.campaign = { id: 5, name: "Inventarizace 2026", status: "draft" };
  state.otherActive = null;
  state.categories = [cat(1), cat(2, { label_required: false })];
  state.items = [
    { id: 101, category_id: 1, room_id: 7, quantity: 1 },
    { id: 102, category_id: 1, room_id: null, quantity: 3 },
    { id: 201, category_id: 2, room_id: 8, quantity: 1 },
  ];
  state.legacyInProgress = null;
  state.campaignInventoryStatuses = [];
  state.activeUsers = [10];
  state.legacyInventory = null;
  state.nextInventoryId = 500;
  for (const fn of [audit, transaction, inventoriesCreate, linesCreateMany, campaignsUpdate, campaignsCreate]) {
    fn.mockClear();
  }
});

describe("POST /api/equipment/inventory-campaigns — založení", () => {
  it("bez správy evidence 403 a nic se nezaloží", async () => {
    state.currentUser = OTHER;
    const res = await create(validBody);
    expect(res.status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("neplatné datum → 400 s field asOfDate", async () => {
    for (const asOfDate of ["31. 12. 2026", "2026-02-30", "", undefined]) {
      const res = await create({ ...validBody, asOfDate });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ field: "asOfDate" });
    }
    expect(campaignsCreate).not.toHaveBeenCalled();
  });

  it("prázdný nebo dlouhý název → 400 s field name", async () => {
    for (const name of ["   ", "x".repeat(201)]) {
      const res = await create({ ...validBody, name });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ field: "name" });
    }
  });

  it("neexistující nebo neaktivní správce → 400 s field managerUserId", async () => {
    const res = await create({ ...validBody, managerUserId: 99 });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ field: "managerUserId" });
    expect(campaignsCreate).not.toHaveBeenCalled();
  });

  it("založí návrh inventarizace k datu s auditem v transakci", async () => {
    const res = await create({ ...validBody, notes: "  Roční  " });
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toEqual({ id: 77 });
    expect(campaignsCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "Inventarizace 2026",
        status: "draft",
        manager_user_id: 10,
        created_by: EDITOR,
        notes: "Roční",
        as_of_date: new Date("2026-12-31T00:00:00Z"),
      }),
    });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "inventory_campaign_create", recordId: 77 }), tx);
  });
});

describe("POST /api/equipment/inventory-campaigns/[id] — spuštění", () => {
  it("bez správy evidence 403", async () => {
    state.currentUser = OTHER;
    expect((await act(5, "start")).status).toBe(403);
    expect((await act(5, "close")).status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("neznámá akce 400", async () => {
    expect((await act(5, "smazat")).status).toBe(400);
  });

  it("neexistující inventarizace 404", async () => {
    state.campaign = null;
    expect((await act(5, "start")).status).toBe(404);
  });

  it("skupina bez zodpovědného zablokuje spuštění (409 a blockers), nic se nezaloží", async () => {
    state.categories = [cat(1), cat(3, { name: "Stroje", responsible_user_id: null })];
    state.items.push({ id: 301, category_id: 3, room_id: null, quantity: 1 });
    const res = await act(5, "start");
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.blockers).toEqual([{ categoryId: 3, name: "Stroje" }]);
    expect(typeof body.error).toBe("string");
    expect(inventoriesCreate).not.toHaveBeenCalled();
    expect(campaignsUpdate).not.toHaveBeenCalled();
  });

  it("spustit jde jen návrh — jinak 409", async () => {
    state.campaign = { id: 5, name: "Inventarizace 2026", status: "active" };
    const res = await act(5, "start");
    expect(res.status).toBe(409);
    expect(inventoriesCreate).not.toHaveBeenCalled();
  });

  it("nic k inventarizaci → 409 (R9)", async () => {
    state.items = [];
    const res = await act(5, "start");
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: "Není co inventarizovat — žádná aktivní skupina s majetkem.",
    });
  });

  it("probíhající inventura skupiny mimo inventarizaci → 409 s existingId", async () => {
    state.legacyInProgress = { id: 42 };
    const res = await act(5, "start");
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ existingId: 42 });
    expect(inventoriesCreate).not.toHaveBeenCalled();
  });

  it("jiná probíhající inventarizace → 409 s existingId", async () => {
    state.otherActive = { id: 4 };
    const res = await act(5, "start");
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ existingId: 4 });
    expect(inventoriesCreate).not.toHaveBeenCalled();
  });

  it("založí inventuru každé skupině s řádky nevyřazených položek a kampaň přepne na active", async () => {
    // Neaktivní skupina a skupina bez položek se přeskočí.
    state.categories.push(cat(4, { is_active: false }), cat(6));
    state.items.push({ id: 401, category_id: 4, room_id: null, quantity: 1 });
    const res = await act(5, "start");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ inventories: 2 });

    expect(inventoriesCreate).toHaveBeenCalledTimes(2);
    expect(inventoriesCreate).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({
        name: "Inventarizace 2026 — Skupina 1",
        status: "in_progress",
        scope_type: "category",
        scope_id: 1,
        campaign_id: 5,
        assigned_user_id: 21,
        method: "scan",
        created_by: EDITOR,
      }),
    });
    expect(inventoriesCreate).toHaveBeenNthCalledWith(2, {
      data: expect.objectContaining({ scope_id: 2, assigned_user_id: 22, method: "document" }),
    });
    expect(linesCreateMany).toHaveBeenCalledWith({
      data: [
        { inventory_id: 500, equipment_id: 101, expected_room_id: 7, expected_qty: 1, line_status: "missing" },
        { inventory_id: 500, equipment_id: 102, expected_room_id: null, expected_qty: 3, line_status: "missing" },
      ],
    });
    expect(linesCreateMany).toHaveBeenCalledWith({
      data: [{ inventory_id: 501, equipment_id: 201, expected_room_id: 8, expected_qty: 1, line_status: "missing" }],
    });
    // Vyřazení se v modulu eviduje stavem „vyřazeno“ (R27), ne datem vyřazení.
    const itemsWhere = (tx.equipment_items.findMany.mock.calls.at(-1) as unknown as [{ where: Record<string, unknown> }])[0]
      .where;
    expect(itemsWhere).toMatchObject({
      OR: [{ status: null }, { status: { not: "vyřazeno" } }],
    });
    expect(itemsWhere).not.toHaveProperty("disposed_at");
    expect(campaignsUpdate).toHaveBeenCalledWith({
      where: { id: 5 },
      data: expect.objectContaining({ status: "active", started_at: expect.any(Date) }),
    });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "inventory_campaign_start",
        recordId: 5,
        oldValues: { status: "draft" },
        detail: expect.objectContaining({ status: "active", inventories: 2, lines: 3 }),
      }),
      tx
    );
  });
});

describe("POST /api/equipment/inventory-campaigns/[id] — uzavření", () => {
  it("s neschválenou inventurou skupiny 409", async () => {
    state.campaign = { id: 5, name: "Inventarizace 2026", status: "active" };
    state.campaignInventoryStatuses = ["approved", "submitted"];
    const res = await act(5, "close");
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain("neschválené: 1");
    expect(campaignsUpdate).not.toHaveBeenCalled();
  });

  it("uzavřít jde jen probíhající inventarizaci", async () => {
    state.campaignInventoryStatuses = ["approved"];
    expect((await act(5, "close")).status).toBe(409);
    expect(campaignsUpdate).not.toHaveBeenCalled();
  });

  it("všechny schválené → closed s auditem v transakci", async () => {
    state.campaign = { id: 5, name: "Inventarizace 2026", status: "active" };
    state.campaignInventoryStatuses = ["approved", "approved"];
    const res = await act(5, "close");
    expect(res.status).toBe(200);
    expect(campaignsUpdate).toHaveBeenCalledWith({
      where: { id: 5 },
      data: expect.objectContaining({ status: "closed", closed_at: expect.any(Date) }),
    });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "inventory_campaign_close", oldValues: { status: "active" } }),
      tx
    );
  });
});

describe("Stará inventura — skeny a uzavření inventury z inventarizace", () => {
  const legacy = (action: string) =>
    legacyInventoryAction(
      new Request("http://x/api/equipment/inventories/9", {
        method: "POST",
        body: JSON.stringify({ action, code: "EQ123" }),
      }) as never,
      { params: Promise.resolve({ id: "9" }) }
    );

  it("scan i complete na inventuře s campaign_id → 409", async () => {
    state.legacyInventory = { id: 9, status: "in_progress", campaign_id: 5, created_by: EDITOR };
    for (const action of ["scan", "complete"]) {
      const res = await legacy(action);
      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toEqual({
        error: "Inventura patří do inventarizace — použijte obrazovku inventury",
      });
    }
  });
});
