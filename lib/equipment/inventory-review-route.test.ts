import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Uživatel 1 = zodpovědný za skupinu 3 (bez správy), 9 = správa evidence, 2 = cizí skupina.
const RESPONSIBLE = 1;
const FOREIGN = 2;
const MANAGER = 9;

type Row = Record<string, unknown>;

/** Malá paměťová DB: jen tolik Prismy, kolik route odevzdání a schválení používá. */
const h = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {};
  const ids: Record<string, number> = {};
  const state = { currentUser: 1 };

  const matches = (row: Row, where: Row | undefined): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([key, cond]) => {
      const value = row[key];
      if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
        const c = cond as Row;
        if ("in" in c) return (c.in as unknown[]).includes(value);
        if ("not" in c) return value !== c.not;
        return false;
      }
      return value === cond;
    });
  };

  const byId = (t: string, id: unknown) => (tables[t] ?? []).find((r) => r.id === id) ?? null;
  const withRelations = (table: string, row: Row): Row => {
    if (table === "equipment_inventory_lines") {
      return {
        ...row,
        equipment_items: byId("equipment_items", row.equipment_id),
        expected_room: byId("equipment_rooms", row.expected_room_id),
        found_room: byId("equipment_rooms", row.found_room_id),
        users_scanned: byId("users", row.scanned_by),
      };
    }
    return { ...row };
  };

  const model = (table: string) => {
    const rows = () => (tables[table] ??= []);
    return {
      findUnique: vi.fn(async (a: { where: Row }) => {
        const r = rows().find((x) => matches(x, a.where));
        return r ? withRelations(table, r) : null;
      }),
      findFirst: vi.fn(async (a: { where: Row }) => {
        const r = rows().find((x) => matches(x, a.where));
        return r ? withRelations(table, r) : null;
      }),
      findMany: vi.fn(async (a: { where?: Row } = {}) =>
        rows()
          .filter((x) => matches(x, a.where))
          .map((r) => withRelations(table, r))
      ),
      create: vi.fn(async (a: { data: Row }) => {
        ids[table] = (ids[table] ?? 1000) + 1;
        const row = { id: ids[table], ...a.data };
        rows().push(row);
        return { ...row };
      }),
      update: vi.fn(async (a: { where: Row; data: Row }) => {
        const r = rows().find((x) => matches(x, a.where));
        if (!r) throw Object.assign(new Error("Not found"), { code: "P2025" });
        Object.assign(r, a.data);
        return withRelations(table, r);
      }),
      updateMany: vi.fn(async (a: { where: Row; data: Row }) => {
        const hit = rows().filter((x) => matches(x, a.where));
        for (const r of hit) Object.assign(r, a.data);
        return { count: hit.length };
      }),
    };
  };

  const tx = {
    $queryRaw: vi.fn(async (_strings: TemplateStringsArray, id: number) =>
      (tables.equipment_inventories ?? [])
        .filter((r) => r.id === id)
        .map((r) => ({
          id: r.id,
          status: r.status,
          method: r.method,
          campaign_id: r.campaign_id,
          assigned_user_id: r.assigned_user_id,
          scope_id: r.scope_id,
        }))
    ),
    equipment_inventories: model("equipment_inventories"),
    equipment_inventory_lines: model("equipment_inventory_lines"),
    equipment_inventory_room_sessions: model("equipment_inventory_room_sessions"),
    equipment_inventory_campaigns: model("equipment_inventory_campaigns"),
    equipment_items: model("equipment_items"),
    equipment_rooms: model("equipment_rooms"),
    equipment_categories: model("equipment_categories"),
    notifications: model("notifications"),
    users: model("users"),
  };
  const audit = vi.fn<(params: Row, db?: unknown) => Promise<void>>(async () => undefined);
  const transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>, _opts?: unknown) => fn(tx));
  return { tables, ids, state, tx, audit, transaction };
});
const { tables, state, tx, audit, transaction } = h;

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: String(h.state.currentUser) } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canWriteEquipment: vi.fn(async (userId: number, categoryId?: number) => userId === 9 || (userId === 1 && categoryId === 3)),
  canManageRegister: vi.fn(async (userId: number) => userId === 9),
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: (p: Row, db?: unknown) => h.audit(p, db),
  logEquipmentAuditSafe: (p: Row) => h.audit(p),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    ...h.tx,
    $transaction: (fn: (t: typeof h.tx) => Promise<unknown>, opts?: unknown) => h.transaction(fn, opts),
  },
}));

import { POST } from "@/app/api/equipment/inventories/[id]/review/route";

const INV = 50;
const CAMPAIGN = 5;
const ROOM_A = 7;
const ROOM_B = 8;

const call = (body: unknown, id = INV) =>
  POST(
    new Request(`http://x/api/equipment/inventories/${id}/review`, { method: "POST", body: JSON.stringify(body) }) as never,
    { params: Promise.resolve({ id: String(id) }) }
  );

const inv = (id = INV) => tables.equipment_inventories.find((r) => r.id === id)!;
const line = (id: number) => tables.equipment_inventory_lines.find((l) => l.id === id)!;
const auditActions = () => audit.mock.calls.map((c) => c[0].action);
const as = (userId: number) => {
  state.currentUser = userId;
};

beforeEach(() => {
  as(RESPONSIBLE);
  for (const key of Object.keys(tables)) delete tables[key];
  for (const key of Object.keys(h.ids)) delete h.ids[key];
  tables.users = [
    { id: RESPONSIBLE, first_name: "Jan", last_name: "Zodpovědný" },
    { id: MANAGER, first_name: "Eva", last_name: "Správcová" },
  ];
  tables.equipment_categories = [{ id: 3, name: "Kancelářská technika" }];
  tables.equipment_rooms = [
    { id: ROOM_A, name: "Kancelář A" },
    { id: ROOM_B, name: "Sklad B" },
  ];
  tables.equipment_items = [
    { id: 101, name: "Notebook", asset_tag: "100001", serial_number: "SN-1", purchase_price: new Prisma.Decimal("1250.50"), quantity: 1 },
    { id: 102, name: "Židle", asset_tag: "100002", serial_number: null, purchase_price: null, quantity: 1 },
    { id: 104, name: "Kabely", asset_tag: "100004", serial_number: null, purchase_price: new Prisma.Decimal("20"), quantity: 5 },
  ];
  tables.equipment_inventory_campaigns = [{ id: CAMPAIGN, status: "active", manager_user_id: MANAGER }];
  tables.equipment_inventories = [
    { id: INV, status: "in_progress", method: "scan", scope_type: "category", scope_id: 3, campaign_id: CAMPAIGN, assigned_user_id: RESPONSIBLE, submitted_at: null, submitted_by: null, approved_at: null, approved_by: null, returned_note: null },
    { id: 70, status: "in_progress", method: "scan", scope_type: "all", scope_id: null, campaign_id: null, assigned_user_id: null },
  ];
  const base = { found_room_id: null, found_method: null, scanned_at: null, scanned_by: null, counted_qty: null, explanation: null, proposed_action: null, notes: null, snapshot: null };
  tables.equipment_inventory_lines = [
    { ...base, id: 1, inventory_id: INV, equipment_id: 101, expected_room_id: ROOM_A, expected_qty: 1, line_status: "found", found_room_id: ROOM_A, found_method: "scan", scanned_at: new Date("2026-12-05T09:30:00.000Z"), scanned_by: RESPONSIBLE },
    { ...base, id: 2, inventory_id: INV, equipment_id: 102, expected_room_id: ROOM_B, expected_qty: 1, line_status: "missing" },
    { ...base, id: 4, inventory_id: INV, equipment_id: 104, expected_room_id: ROOM_A, expected_qty: 5, line_status: "found", counted_qty: 3, found_room_id: ROOM_A, found_method: "manual", scanned_at: new Date("2026-12-05T10:00:00.000Z"), scanned_by: RESPONSIBLE },
    { ...base, id: 99, inventory_id: 60, equipment_id: 101, expected_room_id: ROOM_A, expected_qty: 1, line_status: "missing" },
  ];
  tables.equipment_inventory_room_sessions = [
    { id: 300, inventory_id: INV, room_id: ROOM_A, opened_by: RESPONSIBLE, closed_at: null },
  ];
  tables.notifications = [];
  audit.mockClear();
  transaction.mockClear();
  tx.equipment_inventory_lines.update.mockClear();
});

/** Vysvětlí chybějící řádek a odevzdá (jako zodpovědný). */
async function explainAndSubmit() {
  expect((await call({ action: "explain", lineId: 2, explanation: "Rozbitá, vyhozena", proposedAction: "dispose" })).status).toBe(200);
  expect((await call({ action: "submit" })).status).toBe(200);
  // Vysvětlení zapisuje přes update — testy schválení sledují jen zápisy snímků.
  tx.equipment_inventory_lines.update.mockClear();
}

describe("POST /api/equipment/inventories/[id]/review — přístup a vstup", () => {
  it("cizí skupina → 403 a nic se nezapíše", async () => {
    as(FOREIGN);
    const res = await call({ action: "submit" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Nemáte oprávnění" });
    expect(inv().status).toBe("in_progress");
    expect(transaction).not.toHaveBeenCalled();
  });

  it("neznámá akce → 400 s field", async () => {
    const res = await call({ action: "delete" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Neznámá akce", field: "action" });
  });

  it("neplatné ID → 400, neexistující → 404, inventura bez inventarizace → 409", async () => {
    expect((await call({ action: "submit" }, "abc" as unknown as number)).status).toBe(400);
    expect((await call({ action: "submit" }, 404)).status).toBe(404);
    expect((await call({ action: "submit" }, 70)).status).toBe(409);
  });
});

describe("explain", () => {
  it("uloží vysvětlení a návrh, audit se starými hodnotami", async () => {
    const res = await call({ action: "explain", lineId: 2, explanation: "  Rozbitá, vyhozena  ", proposedAction: "dispose" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ line: { id: 2, explanation: "Rozbitá, vyhozena", proposedAction: "dispose" } });
    expect(line(2)).toMatchObject({ explanation: "Rozbitá, vyhozena", proposed_action: "dispose" });
    const call0 = audit.mock.calls[0];
    expect(call0[0]).toMatchObject({
      action: "inventory_explain",
      tableName: "equipment_inventory_lines",
      recordId: 2,
      oldValues: { explanation: null, proposed_action: null },
      detail: { inventoryId: INV, explanation: "Rozbitá, vyhozena", proposed_action: "dispose" },
    });
    expect(call0[1]).toBe(tx);
  });

  it("proposedAction null návrh smaže, vynechaný ho nechá", async () => {
    line(2).proposed_action = "move";
    await call({ action: "explain", lineId: 2, explanation: "Jinde" });
    expect(line(2).proposed_action).toBe("move");
    await call({ action: "explain", lineId: 2, explanation: "Jinde", proposedAction: null });
    expect(line(2).proposed_action).toBeNull();
  });

  it("prázdné, příliš dlouhé vysvětlení a neplatný návrh → 400 s field", async () => {
    const empty = await call({ action: "explain", lineId: 2, explanation: "   " });
    expect(empty.status).toBe(400);
    expect((await empty.json()).field).toBe("explanation");
    expect((await call({ action: "explain", lineId: 2, explanation: "x".repeat(501) })).status).toBe(400);
    const badAction = await call({ action: "explain", lineId: 2, explanation: "ok", proposedAction: "sell" });
    expect(badAction.status).toBe(400);
    expect((await badAction.json()).field).toBe("proposedAction");
    expect((await call({ action: "explain", lineId: "2", explanation: "ok" })).status).toBe(400);
    expect(line(2).explanation).toBeNull();
  });

  it("řádek jiné inventury → 404", async () => {
    const res = await call({ action: "explain", lineId: 99, explanation: "ok" });
    expect(res.status).toBe(404);
    expect(line(99).explanation).toBeNull();
  });

  it("po odevzdání → 409 „Inventura je odevzdaná“", async () => {
    inv().status = "submitted";
    const res = await call({ action: "explain", lineId: 2, explanation: "ok" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Inventura je odevzdaná" });
    expect(line(2).explanation).toBeNull();
  });
});

describe("submit", () => {
  it("chybějící řádek bez vysvětlení → 400 se seznamem a stav se nemění", async () => {
    const res = await call({ action: "submit" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Inventuru nelze odevzdat.",
      blockers: ["U 1 chybějící položky chybí vysvětlení"],
    });
    expect(inv()).toMatchObject({ status: "in_progress", submitted_at: null });
    expect(tables.notifications).toHaveLength(0);
  });

  it("počítaná položka nalezená bez počtu → 400 a stav se nemění", async () => {
    line(4).counted_qty = null;
    await call({ action: "explain", lineId: 2, explanation: "Rozbitá, vyhozena" });
    const res = await call({ action: "submit" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Inventuru nelze odevzdat.",
      blockers: ["U 1 počítané položky chybí zjištěný počet"],
    });
    expect(inv()).toMatchObject({ status: "in_progress", submitted_at: null });
  });

  it("odevzdá, zavře otevřenou místnost a upozorní vedoucího inventarizace", async () => {
    await explainAndSubmit();
    expect(inv()).toMatchObject({ status: "submitted", submitted_by: RESPONSIBLE });
    expect(inv().submitted_at).toBeInstanceOf(Date);
    expect(tables.equipment_inventory_room_sessions[0].closed_at).toBeInstanceOf(Date);
    expect(tables.notifications).toHaveLength(1);
    expect(tables.notifications[0]).toMatchObject({
      user_id: MANAGER,
      type: "equipment_inventory",
      link: `/equipment/inventarizace/${CAMPAIGN}`,
    });
    const submitAudit = audit.mock.calls.find((c) => c[0].action === "inventory_submit")!;
    expect(submitAudit[0]).toMatchObject({
      oldValues: { status: "in_progress", submitted_at: null, submitted_by: null },
      detail: { status: "submitted", submitted_by: RESPONSIBLE, closedSessionIds: [300] },
    });
  });

  it("odevzdání podruhé → 409", async () => {
    await explainAndSubmit();
    const res = await call({ action: "submit" });
    expect(res.status).toBe(409);
    expect(tables.notifications).toHaveLength(1);
  });
});

describe("return", () => {
  it("zodpovědný bez správy → 403", async () => {
    await explainAndSubmit();
    const res = await call({ action: "return", note: "Doplňte" });
    expect(res.status).toBe(403);
    expect(inv().status).toBe("submitted");
  });

  it("bez poznámky → 400 s field", async () => {
    await explainAndSubmit();
    as(MANAGER);
    const res = await call({ action: "return", note: "  " });
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("note");
    expect((await call({ action: "return", note: "x".repeat(501) })).status).toBe(400);
  });

  it("správa vrátí: zpět do in_progress s poznámkou, notifikace zodpovědnému", async () => {
    await explainAndSubmit();
    as(MANAGER);
    const res = await call({ action: "return", note: " Doplňte židli " });
    expect(res.status).toBe(200);
    expect(inv()).toMatchObject({ status: "in_progress", returned_note: "Doplňte židli", submitted_at: null, submitted_by: null });
    const n = tables.notifications.at(-1)!;
    expect(n).toMatchObject({ user_id: RESPONSIBLE, type: "equipment_inventory", link: `/equipment/inventura/${INV}` });
    expect(auditActions()).toContain("inventory_return");
    // Po vrácení jde znovu vysvětlovat i odevzdat.
    as(RESPONSIBLE);
    await explainAndSubmit();
    expect(inv().status).toBe("submitted");
  });

  it("vrátit probíhající → 409", async () => {
    as(MANAGER);
    expect((await call({ action: "return", note: "x" })).status).toBe(409);
  });
});

describe("approve", () => {
  it("zodpovědný bez správy → 403 a nic se nezapíše", async () => {
    await explainAndSubmit();
    const res = await call({ action: "approve" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Nemáte oprávnění" });
    expect(inv().status).toBe("submitted");
    expect(tx.equipment_inventory_lines.update).not.toHaveBeenCalled();
  });

  it("probíhající → 409", async () => {
    as(MANAGER);
    expect((await call({ action: "approve" })).status).toBe(409);
  });

  it("schválí se snímkem každého řádku; podruhé → 409 a snímek se nepřepíše", async () => {
    await explainAndSubmit();
    as(MANAGER);
    const res = await call({ action: "approve" });
    expect(res.status).toBe(200);
    expect(inv()).toMatchObject({ status: "approved", approved_by: MANAGER });
    expect(inv().approved_at).toBeInstanceOf(Date);
    expect(transaction.mock.calls.at(-1)![1]).toMatchObject({ timeout: 120000 });

    const updates = tx.equipment_inventory_lines.update.mock.calls.map((c) => c[0]);
    expect(updates.map((u) => u.where.id).sort()).toEqual([1, 2, 4]);
    const snapOf = (id: number) => updates.find((u) => u.where.id === id)!.data.snapshot as Row;
    expect(snapOf(1)).toEqual({
      assetTag: "100001",
      name: "Notebook",
      serialNumber: "SN-1",
      categoryName: "Kancelářská technika",
      expectedRoom: "Kancelář A",
      foundRoom: "Kancelář A",
      expectedQty: 1,
      countedQty: null,
      unitPrice: "1250.50",
      status: "found",
      foundMethod: "scan",
      foundBy: "Jan Zodpovědný",
      foundAt: "2026-12-05T09:30:00.000Z",
      explanation: null,
      proposedAction: null,
      note: null,
    });
    expect(snapOf(2)).toMatchObject({ status: "missing", unitPrice: null, explanation: "Rozbitá, vyhozena", proposedAction: "dispose", foundBy: null });
    expect(snapOf(4)).toMatchObject({ expectedQty: 5, countedQty: 3, foundMethod: "manual" });
    expect(line(99).snapshot).toBeNull();

    const approveAudit = audit.mock.calls.find((c) => c[0].action === "inventory_approve")!;
    expect(approveAudit[0]).toMatchObject({
      oldValues: { status: "submitted", approved_at: null, approved_by: null },
      detail: { status: "approved", approved_by: MANAGER, lines: 3 },
    });

    tx.equipment_inventory_lines.update.mockClear();
    const again = await call({ action: "approve" });
    expect(again.status).toBe(409);
    expect(tx.equipment_inventory_lines.update).not.toHaveBeenCalled();
    expect(line(1).snapshot).toBe(snapOf(1));
  });

  it("po schválení změna ceny položky nezmění snímek", async () => {
    await explainAndSubmit();
    as(MANAGER);
    await call({ action: "approve" });
    const stored = tx.equipment_inventory_lines.update.mock.calls.find((c) => c[0].where.id === 1)![0].data.snapshot as Row;

    // Pozdější změna položky (nová cena, přejmenování) po schválení.
    const item = tables.equipment_items.find((i) => i.id === 101)!;
    item.purchase_price = new Prisma.Decimal("9999.99");
    item.name = "Notebook přejmenovaný";

    expect(line(1).snapshot).toEqual(stored);
    expect(line(1).snapshot).toMatchObject({ unitPrice: "1250.50", name: "Notebook" });
    // A schválení už nejde zopakovat, takže snímek z nových hodnot nevznikne.
    expect((await call({ action: "approve" })).status).toBe(409);
    expect(line(1).snapshot).toMatchObject({ unitPrice: "1250.50", name: "Notebook" });
  });

  it("přetížená DB (P2028) → 503", async () => {
    await explainAndSubmit();
    as(MANAGER);
    transaction.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError("timeout", { code: "P2028", clientVersion: "7" });
    });
    const res = await call({ action: "approve" });
    expect(res.status).toBe(503);
    expect(inv().status).toBe("submitted");
  });
});
