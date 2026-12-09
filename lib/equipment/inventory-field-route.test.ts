import { beforeEach, describe, expect, it, vi } from "vitest";

// Uživatel 1 smí zapisovat do skupiny 3 (inventura), uživatel 2 jen do jiné skupiny.
const RESPONSIBLE = 1;
const FOREIGN = 2;

type Row = Record<string, unknown>;

/** Malá paměťová DB: jen tolik Prismy, kolik terénní route používá. */
const h = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {};
  const ids: Record<string, number> = {};
  const state = { currentUser: 1 };

  const matches = (row: Row, where: Row | undefined): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([key, cond]) => {
      if (key === "OR") return (cond as Row[]).some((w) => matches(row, w));
      if (key === "AND") return (cond as Row[]).every((w) => matches(row, w));
      if (key === "inventory_id_equipment_id") return matches(row, cond as Row);
      const value = row[key];
      if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
        const c = cond as Row;
        if ("in" in c) return (c.in as unknown[]).includes(value);
        if ("not" in c) return value !== c.not;
        if ("gte" in c) return value instanceof Date && value >= (c.gte as Date);
        return false;
      }
      return value === cond;
    });
  };

  const withRelations = (table: string, row: Row): Row => {
    const byId = (t: string, id: unknown) => (tables[t] ?? []).find((r) => r.id === id) ?? null;
    if (table === "equipment_inventory_lines") {
      return {
        ...row,
        equipment_items: byId("equipment_items", row.equipment_id),
        expected_room: byId("equipment_rooms", row.expected_room_id),
        found_room: byId("equipment_rooms", row.found_room_id),
      };
    }
    if (table === "equipment_inventory_room_sessions") return { ...row, room: byId("equipment_rooms", row.room_id) };
    if (table === "equipment_categories") {
      return { ...row, users_responsible: byId("users", row.responsible_user_id) };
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
      count: vi.fn(async (a: { where?: Row } = {}) => rows().filter((x) => matches(x, a.where)).length),
      create: vi.fn(async (a: { data: Row }) => {
        if (
          table === "equipment_inventory_lines" &&
          rows().some((x) => x.inventory_id === a.data.inventory_id && x.equipment_id === a.data.equipment_id)
        ) {
          throw Object.assign(new Error("Unique constraint"), { code: "P2002" });
        }
        ids[table] = (ids[table] ?? 1000) + 1;
        // Výchozí hodnoty sloupců jako v DB (otevřená relace má closed_at NULL).
        const defaults = table === "equipment_inventory_room_sessions" ? { closed_at: null } : {};
        const row = { id: ids[table], ...defaults, ...a.data };
        rows().push(row);
        return withRelations(table, row);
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
      (tables.equipment_inventories ?? []).filter((r) => r.id === id).map((r) => ({ id: r.id, status: r.status, method: r.method }))
    ),
    equipment_inventories: model("equipment_inventories"),
    equipment_inventory_lines: model("equipment_inventory_lines"),
    equipment_inventory_room_sessions: model("equipment_inventory_room_sessions"),
    equipment_items: model("equipment_items"),
    equipment_rooms: model("equipment_rooms"),
    equipment_categories: model("equipment_categories"),
    equipment_location_history: model("equipment_location_history"),
    users: model("users"),
  };
  const audit = vi.fn<(params: Row, db?: unknown) => Promise<void>>(async () => undefined);
  const transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  const resolveScanCode = vi.fn();
  return { tables, ids, state, tx, audit, transaction, resolveScanCode };
});
const { tables, state, tx, audit, transaction, resolveScanCode } = h;

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: String(h.state.currentUser) } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canWriteEquipment: vi.fn(async (userId: number, categoryId?: number) => userId === 1 && categoryId === 3),
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: (p: Row, db?: unknown) => h.audit(p, db),
  logEquipmentAuditSafe: (p: Row) => h.audit(p),
}));
vi.mock("@/lib/equipment/scan-resolve", () => ({ resolveScanCode: h.resolveScanCode }));
vi.mock("@/lib/db", () => ({
  prisma: { ...h.tx, $transaction: (fn: (t: typeof h.tx) => Promise<unknown>) => h.transaction(fn) },
}));

import { POST } from "@/app/api/equipment/inventories/[id]/field/route";

const INV = 50;
const ROOM_A = 7;
const ROOM_B = 8;
const ROOM_EMPTY = 9;

const call = (body: unknown, id = INV) =>
  POST(
    new Request(`http://x/api/equipment/inventories/${id}/field`, { method: "POST", body: JSON.stringify(body) }) as never,
    { params: Promise.resolve({ id: String(id) }) }
  );

const roomCode = (roomId: number) => resolveScanCode.mockResolvedValueOnce({ resolution: { type: "room", roomId } });
const itemCode = (itemId: number) => resolveScanCode.mockResolvedValueOnce({ resolution: { type: "item", itemId } });

const line = (id: number) => tables.equipment_inventory_lines.find((l) => l.id === id)!;
const lineOf = (equipmentId: number) => tables.equipment_inventory_lines.filter((l) => l.equipment_id === equipmentId);
const auditActions = () => audit.mock.calls.map((c) => c[0].action);

beforeEach(() => {
  state.currentUser = RESPONSIBLE;
  for (const key of Object.keys(tables)) delete tables[key];
  for (const key of Object.keys(h.ids)) delete h.ids[key];
  tables.users = [{ id: 30, first_name: "Jan", last_name: "Zodpovědný" }];
  tables.equipment_categories = [
    { id: 3, name: "Kancelářská technika", responsible_user_id: 1 },
    { id: 4, name: "Nářadí", responsible_user_id: 30 },
  ];
  tables.equipment_rooms = [
    { id: ROOM_A, name: "Kancelář A" },
    { id: ROOM_B, name: "Sklad B" },
    { id: ROOM_EMPTY, name: "Chodba" },
  ];
  tables.equipment_items = [
    { id: 101, name: "Notebook", asset_tag: "100001", cover_file_id: 12, category_id: 3, room_id: ROOM_A, quantity: 1, status: null },
    { id: 102, name: "Židle", asset_tag: "100002", cover_file_id: null, category_id: 3, room_id: ROOM_B, quantity: 1, status: null },
    { id: 103, name: "Monitor", asset_tag: null, cover_file_id: null, category_id: 3, room_id: null, quantity: 1, status: null },
    { id: 104, name: "Kabely", asset_tag: "100004", cover_file_id: null, category_id: 3, room_id: ROOM_A, quantity: 5, status: null },
    { id: 105, name: "Nová tiskárna", asset_tag: "100005", cover_file_id: null, category_id: 3, room_id: ROOM_B, quantity: 1, status: null },
    { id: 201, name: "Vrtačka", asset_tag: "200001", cover_file_id: null, category_id: 4, room_id: ROOM_A, quantity: 1, status: null },
  ];
  tables.equipment_inventories = [
    { id: INV, status: "in_progress", method: "scan", scope_type: "category", scope_id: 3, campaign_id: 5 },
    { id: 60, status: "in_progress", method: "document", scope_type: "category", scope_id: 3, campaign_id: 5 },
    { id: 70, status: "in_progress", method: "scan", scope_type: "all", scope_id: null, campaign_id: null },
  ];
  const base = { found_room_id: null, found_method: null, scanned_at: null, scanned_by: null, counted_qty: null, notes: null };
  tables.equipment_inventory_lines = [
    { id: 1, inventory_id: INV, equipment_id: 101, expected_room_id: ROOM_A, expected_qty: 1, line_status: "missing", ...base },
    { id: 2, inventory_id: INV, equipment_id: 102, expected_room_id: ROOM_B, expected_qty: 1, line_status: "missing", ...base },
    { id: 3, inventory_id: INV, equipment_id: 103, expected_room_id: null, expected_qty: 1, line_status: "missing", ...base },
    { id: 4, inventory_id: INV, equipment_id: 104, expected_room_id: ROOM_A, expected_qty: 5, line_status: "missing", ...base },
    { id: 11, inventory_id: 60, equipment_id: 101, expected_room_id: ROOM_A, expected_qty: 1, line_status: "missing", ...base },
    { id: 12, inventory_id: 60, equipment_id: 102, expected_room_id: ROOM_B, expected_qty: 1, line_status: "missing", ...base },
  ];
  tables.equipment_inventory_room_sessions = [];
  tables.equipment_location_history = [];
  audit.mockClear();
  transaction.mockClear();
  tx.$queryRaw.mockClear();
  tx.equipment_inventory_lines.updateMany.mockClear();
  resolveScanCode.mockReset();
});

describe("POST /api/equipment/inventories/[id]/field — přístup a stav", () => {
  it("cizí skupina → 403 a nic se nezapíše", async () => {
    state.currentUser = FOREIGN;
    roomCode(ROOM_A);
    const res = await call({ action: "room_open", code: "RM-A" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Nemáte oprávnění" });
    expect(tables.equipment_inventory_room_sessions).toHaveLength(0);
    expect(audit).not.toHaveBeenCalled();
  });

  it("neznámá akce → 400 s field", async () => {
    const res = await call({ action: "smazat" });
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("action");
  });

  it("neexistující inventura → 404", async () => {
    roomCode(ROOM_A);
    const res = await call({ action: "room_open", code: "RM-A" }, 999);
    expect(res.status).toBe(404);
  });

  it("inventura bez inventarizace → 409", async () => {
    roomCode(ROOM_A);
    const res = await call({ action: "room_open", code: "RM-A" }, 70);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Tato inventura nepatří do inventarizace.");
  });

  it("sken po submitted → 409 „Inventura je odevzdaná“ a nic se nezapíše", async () => {
    tables.equipment_inventory_room_sessions.push({ id: 1, inventory_id: INV, room_id: ROOM_A, opened_by: 1, opened_at: new Date(), closed_at: null });
    tables.equipment_inventories[0].status = "submitted";
    itemCode(101);
    const res = await call({ action: "scan", code: "100001" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Inventura je odevzdaná");
    expect(line(1).line_status).toBe("missing");
    expect(audit).not.toHaveBeenCalled();
    // Stav se čte až pod zámkem řádku inventury.
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.$queryRaw.mock.calls[0][0].join("?")).toContain("FOR UPDATE");
  });

  it("schválená inventura → 409 „Inventura je schválená“", async () => {
    tables.equipment_inventories[0].status = "approved";
    roomCode(ROOM_A);
    const res = await call({ action: "room_open", code: "RM-A" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Inventura je schválená");
  });
});

describe("room_open / room_close", () => {
  it("otevře místnost a vrátí očekávané položky ve tvaru FieldLine", async () => {
    roomCode(ROOM_A);
    const res = await call({ action: "room_open", code: "RM-A" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.session).toMatchObject({ roomId: ROOM_A, roomName: "Kancelář A" });
    expect(body.message).toBeUndefined();
    expect(body.expected).toHaveLength(2);
    expect(body.expected[0]).toEqual({
      id: 1,
      itemId: 101,
      name: "Notebook",
      assetTag: "100001",
      photoUrl: "/api/equipment/101/files/12",
      status: "missing",
      expectedRoomName: "Kancelář A",
      foundRoomName: null,
      expectedQty: 1,
      countedQty: null,
      isCounted: false,
    });
    expect(resolveScanCode).toHaveBeenCalledWith("RM-A", "room");
    expect(auditActions()).toEqual(["inventory_room_open"]);
    expect(audit.mock.calls[0][1]).toBe(tx);
  });

  it("místnost bez očekávaných položek → 200 s message „Z vaší skupiny tu nic být nemá“", async () => {
    roomCode(ROOM_EMPTY);
    const res = await call({ action: "room_open", code: "RM-C" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.expected).toEqual([]);
    expect(body.message).toBe("Z vaší skupiny tu nic být nemá");
  });

  it("kód položky místo místnosti → 400", async () => {
    resolveScanCode.mockResolvedValueOnce({ resolution: { type: "wrong_kind", found: "item" } });
    const res = await call({ action: "room_open", code: "100001" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.field).toBe("code");
    expect(body.code).toBe("item_code");
  });

  it("otevření jiné místnosti zavře předchozí relaci; znovuotevření téže vrátí stejnou relaci", async () => {
    roomCode(ROOM_A);
    const first = (await (await call({ action: "room_open", code: "RM-A" })).json()).session.id;
    roomCode(ROOM_A);
    const again = (await (await call({ action: "room_open", code: "RM-A" })).json()).session.id;
    expect(again).toBe(first);
    roomCode(ROOM_B);
    const second = (await (await call({ action: "room_open", code: "RM-B" })).json()).session.id;
    expect(second).not.toBe(first);
    const open = tables.equipment_inventory_room_sessions.filter((s) => s.closed_at === null);
    expect(open.map((s) => s.id)).toEqual([second]);
  });

  it("room_close bez otevřené místnosti → 409", async () => {
    const res = await call({ action: "room_close" });
    expect(res.status).toBe(409);
  });

  it("room_close vrátí souhrn (nalezeno, chybějící) a relaci zavře", async () => {
    roomCode(ROOM_A);
    await call({ action: "room_open", code: "RM-A" });
    itemCode(101);
    await call({ action: "scan", code: "100001" });
    itemCode(102); // patří do Skladu B → nalezeno jinde v Kanceláři A
    await call({ action: "scan", code: "100002" });
    const res = await call({ action: "room_close" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary.found).toBe(2);
    expect(body.summary.missing.map((l: { id: number }) => l.id)).toEqual([4]);
    expect(tables.equipment_inventory_room_sessions.every((s) => s.closed_at !== null)).toBe(true);
    expect(auditActions()).toContain("inventory_room_close");
  });
});

describe("scan", () => {
  const openRoom = async (roomId = ROOM_A) => {
    roomCode(roomId);
    await call({ action: "room_open", code: "RM" });
    audit.mockClear();
  };

  it("sken bez otevřené místnosti → 400 „Nejdřív naskenujte QR místnosti“", async () => {
    itemCode(101);
    const res = await call({ action: "scan", code: "100001" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Nejdřív naskenujte QR místnosti");
    expect(line(1).line_status).toBe("missing");
  });

  it("nalezeno v očekávané místnosti", async () => {
    await openRoom();
    itemCode(101);
    const res = await call({ action: "scan", code: "100001" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.decision).toBe("found");
    expect(body.requiresCount).toBe(false);
    expect(body.line).toMatchObject({ id: 1, status: "found", foundRoomName: "Kancelář A" });
    expect(line(1)).toMatchObject({ line_status: "found", found_room_id: ROOM_A, found_method: "scan", scanned_by: 1 });
    expect(resolveScanCode).toHaveBeenLastCalledWith("100001", "item");
    expect(auditActions()).toEqual(["inventory_scan"]);
    expect(audit.mock.calls[0][0]).toMatchObject({
      tableName: "equipment_inventory_lines",
      recordId: 1,
      oldValues: { line_status: "missing", found_room_id: null },
    });
  });

  it("dvojitý sken téhož → druhý `already` a jediný zápis", async () => {
    await openRoom();
    itemCode(101);
    await call({ action: "scan", code: "100001" });
    const firstScan = line(1).scanned_at;
    itemCode(101);
    const res = await call({ action: "scan", code: "100001" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.decision).toBe("already");
    expect(body.line.id).toBe(1);
    expect(lineOf(101).filter((l) => l.inventory_id === INV)).toHaveLength(1);
    expect(line(1).scanned_at).toBe(firstScan);
    expect(tx.equipment_inventory_lines.updateMany).toHaveBeenCalledTimes(1);
    expect(auditActions()).toEqual(["inventory_scan"]);
  });

  it("položka jiné místnosti → found_elsewhere (stav unexpected)", async () => {
    await openRoom();
    itemCode(102);
    const body = await (await call({ action: "scan", code: "100002" })).json();
    expect(body.decision).toBe("found_elsewhere");
    expect(line(2)).toMatchObject({ line_status: "unexpected", found_room_id: ROOM_A });
  });

  it("položka bez místnosti → found_no_room", async () => {
    await openRoom();
    itemCode(103);
    const body = await (await call({ action: "scan", code: "x" })).json();
    expect(body.decision).toBe("found_no_room");
    expect(line(3)).toMatchObject({ line_status: "found", found_room_id: ROOM_A });
  });

  it("položka mimo seznam → extra, založí řádek s found_room_id", async () => {
    await openRoom();
    itemCode(105);
    const body = await (await call({ action: "scan", code: "100005" })).json();
    expect(body.decision).toBe("extra");
    const created = lineOf(105);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      inventory_id: INV,
      line_status: "extra",
      expected_room_id: ROOM_B,
      expected_qty: 1,
      found_room_id: ROOM_A,
      found_method: "scan",
      scanned_by: 1,
    });
    expect(body.line.id).toBe(created[0].id);
  });

  it("souběžné založení téhož řádku (P2002) → already, ne 500", async () => {
    await openRoom();
    tx.equipment_inventory_lines.findUnique.mockResolvedValueOnce(null); // druhý telefon ještě řádek neviděl
    tables.equipment_inventory_lines.push({
      id: 77, inventory_id: INV, equipment_id: 105, expected_room_id: ROOM_B, expected_qty: 1, line_status: "extra",
      found_room_id: ROOM_A, found_method: "scan", scanned_at: new Date(), scanned_by: 1, counted_qty: null, notes: null,
    });
    itemCode(105);
    const res = await call({ action: "scan", code: "100005" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.decision).toBe("already");
    expect(body.line.id).toBe(77);
    expect(lineOf(105)).toHaveLength(1);
  });

  it("položka jiné skupiny → other_category se jménem skupiny a zodpovědného, nic se nezapíše", async () => {
    await openRoom();
    itemCode(201);
    const body = await (await call({ action: "scan", code: "200001" })).json();
    expect(body).toEqual({ decision: "other_category", categoryName: "Nářadí", responsibleName: "Jan Zodpovědný" });
    expect(lineOf(201)).toHaveLength(0);
    expect(audit).not.toHaveBeenCalled();
  });

  it("počítaná položka → requiresCount; opakovaný sken bez počtu ho vrací znovu", async () => {
    await openRoom();
    itemCode(104);
    const first = await (await call({ action: "scan", code: "100004" })).json();
    expect(first).toMatchObject({ decision: "found", requiresCount: true });
    itemCode(104);
    const again = await (await call({ action: "scan", code: "100004" })).json();
    expect(again).toMatchObject({ decision: "already", requiresCount: true });
    await call({ action: "count", lineId: 4, countedQty: 5 });
    itemCode(104);
    const afterCount = await (await call({ action: "scan", code: "100004" })).json();
    expect(afterCount).toMatchObject({ decision: "already", requiresCount: false });
  });

  it("QR místnosti při skenu položky → 400 se strojovým kódem room_qr", async () => {
    await openRoom();
    resolveScanCode.mockResolvedValueOnce({ resolution: { type: "wrong_kind", found: "room" } });
    const res = await call({ action: "scan", code: "RM-A" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ field: "code", code: "room_qr" });
  });

  it("neznámý kód → 404", async () => {
    await openRoom();
    resolveScanCode.mockResolvedValueOnce({ resolution: { type: "not_found" } });
    const res = await call({ action: "scan", code: "neni" });
    expect(res.status).toBe(404);
  });
});

describe("count / manual_found", () => {
  it("count s -1 → 400", async () => {
    const res = await call({ action: "count", lineId: 4, countedQty: -1 });
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("countedQty");
    expect(line(4).counted_qty).toBeNull();
  });

  it("count 0 → chybí a vymaže údaje o nálezu", async () => {
    Object.assign(line(4), { line_status: "found", found_room_id: ROOM_A, found_method: "scan", scanned_at: new Date(), scanned_by: 1 });
    const res = await call({ action: "count", lineId: 4, countedQty: 0 });
    expect(res.status).toBe(200);
    expect(line(4)).toMatchObject({
      line_status: "missing", counted_qty: 0, found_room_id: null, found_method: null, scanned_at: null, scanned_by: null,
    });
    expect((await res.json()).line).toMatchObject({ id: 4, status: "missing", countedQty: 0 });
    expect(auditActions()).toEqual(["inventory_count"]);
    expect(audit.mock.calls[0][0]).toMatchObject({ recordId: 4, oldValues: { line_status: "found", counted_qty: null } });
  });

  it("count > 0 u chybějícího řádku → nalezeno ručně v otevřené místnosti", async () => {
    tables.equipment_inventory_room_sessions.push({ id: 1, inventory_id: INV, room_id: ROOM_A, opened_by: 1, opened_at: new Date(), closed_at: null });
    const res = await call({ action: "count", lineId: 4, countedQty: 3 });
    expect(res.status).toBe(200);
    expect(line(4)).toMatchObject({ line_status: "found", counted_qty: 3, found_method: "manual", found_room_id: ROOM_A, scanned_by: 1 });
  });

  it("count u už nalezeného řádku změní jen počet", async () => {
    const at = new Date("2026-12-01T10:00:00Z");
    Object.assign(line(4), { line_status: "unexpected", found_room_id: ROOM_B, found_method: "scan", scanned_at: at, scanned_by: 1 });
    await call({ action: "count", lineId: 4, countedQty: 7 });
    expect(line(4)).toMatchObject({ line_status: "unexpected", counted_qty: 7, found_room_id: ROOM_B, found_method: "scan", scanned_at: at });
  });

  // R28: počet jen u počítané položky (stejné pravidlo jako requiresCount po skenu).
  it("count u kusové položky → 400 field countedQty a nic se nezapíše", async () => {
    for (const countedQty of [1, 3, 0]) {
      const res = await call({ action: "count", lineId: 1, countedQty });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "Počet se zadává jen u počítané položky (evidované množství větší než 1).",
        field: "countedQty",
      });
    }
    expect(line(1)).toMatchObject({ line_status: "missing", counted_qty: null });
    expect(audit).not.toHaveBeenCalled();
  });

  it("odpověď API nese isCounted podle serverového pravidla", async () => {
    const piece = await (await call({ action: "manual_found", lineId: 2 })).json();
    expect(piece.line.isCounted).toBe(false);
    const counted = await (await call({ action: "count", lineId: 4, countedQty: 5 })).json();
    expect(counted.line.isCounted).toBe(true);
  });

  it("count u řádku jiné inventury → 404", async () => {
    const res = await call({ action: "count", lineId: 11, countedQty: 1 });
    expect(res.status).toBe(404);
  });

  it("manual_found u chybějícího řádku → nalezeno ručně (bez otevřené místnosti found_room_id null)", async () => {
    const res = await call({ action: "manual_found", lineId: 2 });
    expect(res.status).toBe(200);
    expect(line(2)).toMatchObject({ line_status: "found", found_method: "manual", found_room_id: null, scanned_by: 1 });
    expect(auditActions()).toEqual(["inventory_manual_found"]);
  });

  it("manual_found u už nalezeného řádku → 409", async () => {
    line(2).line_status = "found";
    const res = await call({ action: "manual_found", lineId: 2 });
    expect(res.status).toBe(409);
  });

  // R13: řádek „navíc“ vznikl jen skenem — položka fyzicky je, počet 0 by ji v soupisu udělal chybějící.
  it("count 0 u řádku navíc → 400 field countedQty a nic se nezapíše", async () => {
    tables.equipment_inventory_lines.push({
      id: 20, inventory_id: INV, equipment_id: 105, expected_room_id: ROOM_B, expected_qty: 3, line_status: "extra",
      found_room_id: ROOM_A, found_method: "scan", scanned_at: new Date(), scanned_by: 1, counted_qty: null, notes: null,
    });
    const res = await call({ action: "count", lineId: 20, countedQty: 0 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Položka navíc byla fyzicky nalezena — počet musí být alespoň 1.",
      field: "countedQty",
    });
    expect(line(20)).toMatchObject({ line_status: "extra", counted_qty: null, found_room_id: ROOM_A });
    expect(audit).not.toHaveBeenCalled();
  });

  // R14: ruční nález a počet > 0 rozliší místnost stejně jako sken.
  const openSession = (roomId: number) =>
    tables.equipment_inventory_room_sessions.push({ id: 1, inventory_id: INV, room_id: roomId, opened_by: 1, opened_at: new Date(), closed_at: null });

  it("manual_found v jiné než očekávané místnosti → nalezeno jinde (unexpected)", async () => {
    openSession(ROOM_A);
    const res = await call({ action: "manual_found", lineId: 2 }); // čeká se ve Skladu B
    expect(res.status).toBe(200);
    expect(line(2)).toMatchObject({ line_status: "unexpected", found_method: "manual", found_room_id: ROOM_A });
    expect((await res.json()).line.status).toBe("unexpected");
  });

  it("manual_found v očekávané místnosti → found", async () => {
    openSession(ROOM_B);
    await call({ action: "manual_found", lineId: 2 });
    expect(line(2)).toMatchObject({ line_status: "found", found_room_id: ROOM_B });
  });

  it("manual_found u položky bez očekávané místnosti → found", async () => {
    openSession(ROOM_A);
    await call({ action: "manual_found", lineId: 3 });
    expect(line(3)).toMatchObject({ line_status: "found", found_room_id: ROOM_A });
  });

  it("count > 0 u chybějícího řádku v jiné místnosti → unexpected", async () => {
    openSession(ROOM_B);
    const res = await call({ action: "count", lineId: 4, countedQty: 2 }); // čeká se v Kanceláři A
    expect(res.status).toBe(200);
    expect(line(4)).toMatchObject({ line_status: "unexpected", counted_qty: 2, found_method: "manual", found_room_id: ROOM_B });
  });

  // R28: opakování po ztracené odpovědi — stav už je cílový → úspěch bez druhého zápisu a auditu.
  it("manual_found podruhé ve stejné místnosti → 200 se stejným řádkem, jediný zápis a audit", async () => {
    openSession(ROOM_A);
    expect((await call({ action: "manual_found", lineId: 2, roomId: ROOM_A })).status).toBe(200);
    const first = { ...line(2) };
    const res = await call({ action: "manual_found", lineId: 2, roomId: ROOM_A });
    expect(res.status).toBe(200);
    expect((await res.json()).line).toMatchObject({ id: 2, status: "unexpected" });
    expect(line(2)).toEqual(first);
    expect(auditActions()).toEqual(["inventory_manual_found"]);
  });

  it("manual_found u řádku nalezeného ručně v jiné místnosti nebo skenem → 409", async () => {
    Object.assign(line(2), { line_status: "found", found_method: "manual", found_room_id: ROOM_B });
    openSession(ROOM_A);
    expect((await call({ action: "manual_found", lineId: 2 })).status).toBe(409);
    Object.assign(line(2), { found_method: "scan", found_room_id: ROOM_A });
    expect((await call({ action: "manual_found", lineId: 2 })).status).toBe(409);
    expect(audit).not.toHaveBeenCalled();
  });

  it("count > 0 u chybějícího řádku bez otevřené místnosti → found, found_room_id null", async () => {
    await call({ action: "count", lineId: 4, countedQty: 2 });
    expect(line(4)).toMatchObject({ line_status: "found", counted_qty: 2, found_method: "manual", found_room_id: null });
  });
});

describe("document_verify", () => {
  it("u method scan → 400", async () => {
    const res = await call({ action: "document_verify", lineIds: [1], note: "Faktura 2026/15" });
    expect(res.status).toBe(400);
    expect(line(1).line_status).toBe("missing");
  });

  it("ověří vybrané řádky dokladem s poznámkou a jedním souhrnným auditem", async () => {
    const res = await call({ action: "document_verify", lineIds: [11, 12], note: "  Faktura 2026/15  " }, 60);
    expect(res.status).toBe(200);
    for (const id of [11, 12]) {
      expect(line(id)).toMatchObject({ line_status: "found", found_method: "document", notes: "Faktura 2026/15", scanned_by: 1 });
    }
    expect((await res.json()).lines).toHaveLength(2);
    expect(auditActions()).toEqual(["inventory_document_verify"]);
    expect(audit.mock.calls[0][0].detail).toMatchObject({ lineIds: [11, 12] });
    // Audit nese staré hodnoty všech měněných polí, i času a autora zjištění.
    expect(audit.mock.calls[0][0].oldValues).toEqual({
      lines: {
        11: { line_status: "missing", found_method: null, notes: null, scanned_at: null, scanned_by: null },
        12: { line_status: "missing", found_method: null, notes: null, scanned_at: null, scanned_by: null },
      },
    });
  });

  // R28: dokladem jen chybějící řádky; už ověřené dokladem projdou beze změny (opakování po ztracené odpovědi).
  it("už zjištěný řádek (sken / navíc) se přeskočí a nahlásí, chybějící se ověří", async () => {
    Object.assign(line(12), { line_status: "unexpected", found_room_id: ROOM_A, found_method: "scan", scanned_by: 1 });
    tables.equipment_inventory_lines.push({
      id: 13, inventory_id: 60, equipment_id: 105, expected_room_id: ROOM_B, expected_qty: 1, line_status: "extra",
      found_room_id: ROOM_A, found_method: "scan", scanned_at: null, scanned_by: 1, counted_qty: null, notes: null,
    });
    const res = await call({ action: "document_verify", lineIds: [11, 12, 13], note: "Faktura 2026/15" }, 60);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lines.map((l: { id: number }) => l.id)).toEqual([11]);
    expect(body.skippedLineIds).toEqual([12, 13]);
    expect(line(11)).toMatchObject({ line_status: "found", found_method: "document" });
    expect(line(12)).toMatchObject({ line_status: "unexpected", found_method: "scan", found_room_id: ROOM_A, notes: null });
    expect(line(13)).toMatchObject({ line_status: "extra", found_method: "scan", notes: null });
    expect(audit.mock.calls[0][0].detail).toMatchObject({ lineIds: [11] });
    const oldValues = audit.mock.calls[0][0].oldValues as { lines: Record<string, unknown> };
    expect(Object.keys(oldValues.lines)).toEqual(["11"]);
  });

  it("všechny vybrané řádky už zjištěné jinak → 409 a nic se nezmění", async () => {
    Object.assign(line(11), { line_status: "found", found_method: "manual", found_room_id: null });
    const res = await call({ action: "document_verify", lineIds: [11], note: "Doklad" }, 60);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Vybrané položky už jsou zjištěné jinak — dokladem jde ověřit jen chybějící.");
    expect(line(11)).toMatchObject({ found_method: "manual", notes: null });
    expect(audit).not.toHaveBeenCalled();
  });

  it("opakované ověření už ověřených dokladem → 200 bez nového zápisu a auditu", async () => {
    await call({ action: "document_verify", lineIds: [11, 12], note: "Faktura 2026/15" }, 60);
    const firstAt = line(11).scanned_at;
    audit.mockClear();
    tx.equipment_inventory_lines.updateMany.mockClear();
    const res = await call({ action: "document_verify", lineIds: [11, 12], note: "Faktura 2026/15" }, 60);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lines).toHaveLength(2);
    expect(body.skippedLineIds).toEqual([]);
    expect(line(11).scanned_at).toBe(firstAt);
    expect(tx.equipment_inventory_lines.updateMany).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("řádek jiné inventury → 400 a nic se nezmění", async () => {
    const res = await call({ action: "document_verify", lineIds: [11, 1], note: "Doklad" }, 60);
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("lineIds");
    expect(line(11).line_status).toBe("missing");
  });

  it("prázdná nebo dlouhá poznámka → 400 field note", async () => {
    for (const note of ["   ", "x".repeat(256)]) {
      const res = await call({ action: "document_verify", lineIds: [11], note }, 60);
      expect(res.status).toBe(400);
      expect((await res.json()).field).toBe("note");
    }
  });
});

describe("assign_room", () => {
  it("položka s místností → 409", async () => {
    Object.assign(line(1), { line_status: "found", found_room_id: ROOM_A });
    const res = await call({ action: "assign_room", lineId: 1 });
    expect(res.status).toBe(409);
    expect(tables.equipment_location_history).toHaveLength(0);
  });

  it("řádek bez zjištěné místnosti → 409", async () => {
    const res = await call({ action: "assign_room", lineId: 3 });
    expect(res.status).toBe(409);
  });

  it("opakované assign_room po úspěchu → 200 bez druhé historie a auditu", async () => {
    Object.assign(line(3), { line_status: "found", found_room_id: ROOM_A, found_method: "scan" });
    expect((await call({ action: "assign_room", lineId: 3 })).status).toBe(200);
    const res = await call({ action: "assign_room", lineId: 3 });
    expect(res.status).toBe(200);
    expect((await res.json()).line).toMatchObject({ id: 3 });
    expect(tables.equipment_location_history).toHaveLength(1);
    expect(auditActions()).toEqual(["inventory_assign_room"]);
  });

  it("položka už má zjištěnou místnost, ale ne z inventury (přesun) → 409", async () => {
    Object.assign(line(3), { line_status: "found", found_room_id: ROOM_A, found_method: "scan" });
    tables.equipment_items.find((i) => i.id === 103)!.room_id = ROOM_A;
    tables.equipment_location_history.push({ id: 1, equipment_id: 103, from_room_id: null, to_room_id: ROOM_A, source: "transfer" });
    const res = await call({ action: "assign_room", lineId: 3 });
    expect(res.status).toBe(409);
  });

  it("zapíše první místnost položce bez místnosti s historií ze zdroje inventura", async () => {
    Object.assign(line(3), { line_status: "found", found_room_id: ROOM_A, found_method: "scan" });
    const res = await call({ action: "assign_room", lineId: 3 });
    expect(res.status).toBe(200);
    expect(tables.equipment_items.find((i) => i.id === 103)!.room_id).toBe(ROOM_A);
    expect(tables.equipment_location_history).toHaveLength(1);
    expect(tables.equipment_location_history[0]).toMatchObject({
      equipment_id: 103,
      from_room_id: null,
      to_room_id: ROOM_A,
      transferred_by: 1,
      source: "inventory",
    });
    expect(tables.equipment_location_history[0]).not.toHaveProperty("protocol_number");
    expect(auditActions()).toEqual(["inventory_assign_room"]);
    expect(audit.mock.calls[0][0]).toMatchObject({ recordId: 3, oldValues: { room_id: null }, detail: { room_id: ROOM_A } });
  });
});

// R16: akce míří na místnost, kterou obrazovka ukazuje — jinak 409 room_changed a nic se nezapíše.
describe("zobrazená místnost (roomId)", () => {
  const openSession = (roomId: number) =>
    tables.equipment_inventory_room_sessions.push({
      id: 1, inventory_id: INV, room_id: roomId, opened_by: 1, opened_at: new Date(), closed_at: null,
    });
  const roomChanged = { error: "Místnost se mezitím změnila na jiném zařízení. Obrazovka se obnoví.", code: "room_changed" };

  it("scan se shodnou místností projde", async () => {
    openSession(ROOM_A);
    itemCode(101);
    const res = await call({ action: "scan", code: "100001", roomId: ROOM_A });
    expect(res.status).toBe(200);
    expect(line(1)).toMatchObject({ line_status: "found", found_room_id: ROOM_A });
  });

  it("scan s jinou místností → 409 room_changed, nic se nezapíše", async () => {
    openSession(ROOM_B);
    itemCode(101);
    const res = await call({ action: "scan", code: "100001", roomId: ROOM_A });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual(roomChanged);
    expect(line(1).line_status).toBe("missing");
    expect(audit).not.toHaveBeenCalled();
    // Kontrola až pod zámkem inventury (v transakci).
    expect(transaction).toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it("scan s roomId, když žádná místnost není otevřená → 409 room_changed", async () => {
    itemCode(101);
    const res = await call({ action: "scan", code: "100001", roomId: ROOM_A });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("room_changed");
    expect(line(1).line_status).toBe("missing");
  });

  it("room_close s jinou místností → 409 a relace zůstane otevřená; se shodnou ji zavře", async () => {
    openSession(ROOM_B);
    const wrong = await call({ action: "room_close", roomId: ROOM_A });
    expect(wrong.status).toBe(409);
    expect((await wrong.json()).code).toBe("room_changed");
    expect(tables.equipment_inventory_room_sessions[0].closed_at).toBeNull();
    expect(audit).not.toHaveBeenCalled();
    const ok = await call({ action: "room_close", roomId: ROOM_B });
    expect(ok.status).toBe(200);
    expect(tables.equipment_inventory_room_sessions[0].closed_at).not.toBeNull();
  });

  it("manual_found a count s jinou místností → 409 bez zápisu; se shodnou projdou", async () => {
    openSession(ROOM_B);
    const manual = await call({ action: "manual_found", lineId: 2, roomId: ROOM_A });
    expect(manual.status).toBe(409);
    expect(line(2).line_status).toBe("missing");
    const count = await call({ action: "count", lineId: 4, countedQty: 3, roomId: ROOM_A });
    expect(count.status).toBe(409);
    expect(line(4)).toMatchObject({ line_status: "missing", counted_qty: null });
    expect(audit).not.toHaveBeenCalled();

    expect((await call({ action: "manual_found", lineId: 2, roomId: ROOM_B })).status).toBe(200);
    expect(line(2)).toMatchObject({ line_status: "found", found_room_id: ROOM_B });
    expect((await call({ action: "count", lineId: 4, countedQty: 3, roomId: ROOM_B })).status).toBe(200);
    expect(line(4)).toMatchObject({ counted_qty: 3, found_room_id: ROOM_B });
  });

  it("bez roomId se chová jako dosud (zpětná kompatibilita)", async () => {
    openSession(ROOM_B);
    itemCode(101);
    const res = await call({ action: "scan", code: "100001" });
    expect(res.status).toBe(200);
    expect(line(1).line_status).toBe("unexpected");
  });

  it("neplatné roomId → 400 field roomId", async () => {
    const res = await call({ action: "room_close", roomId: "A" });
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("roomId");
  });
});
