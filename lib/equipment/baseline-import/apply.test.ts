import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Provedení převzetí stavu nad in-memory „databází“ (mock `tx`). Vymyšlená data —
 * žádná skutečná inventární čísla, místnosti ani doklady.
 */
type Rec = Record<string, unknown> & { id: number };
type Where = Record<string, unknown>;

const h = vi.hoisted(() => {
  const db = {
    items: [] as Rec[],
    rooms: [] as Rec[],
    categories: [] as Rec[],
    assignments: [] as Rec[],
    history: [] as Rec[],
    pool: [] as Rec[],
    audit: [] as { params: Record<string, unknown>; db: unknown }[],
    nextId: 1000,
  };
  const log: string[] = [];
  const hooks: { beforeUpdateMany: (() => void) | null; auditThrowsOnCall: number | null } = {
    beforeUpdateMany: null,
    auditThrowsOnCall: null,
  };
  const state = { series: { start: 140000, lastIssued: null as number | null } as { start: number; lastIssued: number | null } | null };
  return { db, log, hooks, state };
});

function eq(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

function matches(rec: Record<string, unknown>, where: Where | undefined): boolean {
  for (const [k, cond] of Object.entries(where ?? {})) {
    if (k === "OR") {
      if (!(cond as Where[]).some((c) => matches(rec, c))) return false;
      continue;
    }
    if (k === "AND") {
      if (!(cond as Where[]).every((c) => matches(rec, c))) return false;
      continue;
    }
    if (k === "equipment_assignments") {
      const rel = h.db.assignments.filter((a) => a.equipment_id === rec.id);
      const none = (cond as { none?: Where }).none;
      if (none && rel.some((a) => matches(a, none))) return false;
      continue;
    }
    const v = rec[k];
    if (cond === null || typeof cond !== "object" || cond instanceof Date) {
      if (!eq(v ?? null, cond)) return false;
      continue;
    }
    const c = cond as Record<string, unknown>;
    if ("in" in c && !(c.in as unknown[]).some((x) => eq(v, x))) return false;
    // SQL: NOT IN / <> nad NULL není pravda (Prisma se chová stejně).
    if ("notIn" in c && (v == null || (c.notIn as unknown[]).some((x) => eq(v, x)))) return false;
    if ("not" in c) {
      if (c.not === null ? v == null : v == null || eq(v, c.not)) return false;
    }
    if ("startsWith" in c && !(typeof v === "string" && v.startsWith(c.startsWith as string))) return false;
    if ("contains" in c && !(typeof v === "string" && v.includes(c.contains as string))) return false;
  }
  return true;
}

function withRelations(rec: Rec, select: Record<string, unknown> | undefined): Rec {
  const out: Rec = { ...rec };
  const rel = select?.equipment_assignments as { where?: Where; take?: number } | undefined;
  if (rel) {
    out.equipment_assignments = h.db.assignments
      .filter((a) => a.equipment_id === rec.id && matches(a, rel.where))
      .slice(0, rel.take ?? Infinity)
      .map((a) => ({ id: a.id }));
  }
  return out;
}

const tx = {
  equipment_items: {
    findMany: vi.fn(async (args: { where?: Where; select?: Record<string, unknown> }) => {
      h.log.push("equipment_items.findMany");
      return h.db.items.filter((i) => matches(i, args?.where)).map((i) => withRelations(i, args?.select));
    }),
    findUnique: vi.fn(async (args: { where: { id: number } }) => {
      h.log.push("equipment_items.findUnique");
      const it = h.db.items.find((i) => i.id === args.where.id);
      return it ? { ...it } : null;
    }),
    update: vi.fn(async (args: { where: { id: number }; data: Record<string, unknown> }) => {
      h.log.push("equipment_items.update");
      const it = h.db.items.find((i) => i.id === args.where.id)!;
      Object.assign(it, args.data);
      return { ...it };
    }),
    updateMany: vi.fn(async (args: { where: Where; data: Record<string, unknown> }) => {
      h.log.push("equipment_items.updateMany");
      h.hooks.beforeUpdateMany?.();
      const hit = h.db.items.filter((i) => matches(i, args.where));
      for (const it of hit) Object.assign(it, args.data);
      return { count: hit.length };
    }),
    create: vi.fn(async (args: { data: Record<string, unknown> }) => {
      h.log.push("equipment_items.create");
      const rec: Rec = { id: ++h.db.nextId, ...args.data };
      h.db.items.push(rec);
      return { id: rec.id };
    }),
  },
  equipment_rooms: {
    findMany: vi.fn(async () => {
      h.log.push("equipment_rooms.findMany");
      return h.db.rooms.map((r) => ({ ...r }));
    }),
    findUnique: vi.fn(async (args: { where: { id: number } }) => {
      h.log.push("equipment_rooms.findUnique");
      const r = h.db.rooms.find((x) => x.id === args.where.id);
      return r ? { ...r } : null;
    }),
  },
  equipment_categories: {
    findMany: vi.fn(async (args: { where?: Where }) => {
      h.log.push("equipment_categories.findMany");
      return h.db.categories.filter((c) => matches(c, args?.where)).map((c) => ({ ...c }));
    }),
  },
  equipment_location_history: {
    create: vi.fn(async (args: { data: Record<string, unknown> }) => {
      h.log.push("equipment_location_history.create");
      const rec: Rec = { id: ++h.db.nextId, ...args.data };
      h.db.history.push(rec);
      return { ...rec };
    }),
    update: vi.fn(async (args: { where: { id: number }; data: Record<string, unknown> }) => {
      h.log.push("equipment_location_history.update");
      const rec = h.db.history.find((x) => x.id === args.where.id)!;
      Object.assign(rec, args.data);
      return { ...rec };
    }),
  },
  equipment_qr_pool: {
    count: vi.fn(async (args: { where: Where }) => {
      h.log.push("equipment_qr_pool.count");
      return h.db.pool.filter((p) => matches(p, args.where)).length;
    }),
  },
  audit_log: { create: vi.fn(async () => ({})) },
};

const allocate = vi.fn(async (_tx: unknown, n: number) => {
  h.log.push("allocateAssetTags");
  const s = h.state.series!;
  const first = Math.max(s.start, (s.lastIssued ?? 0) + 1);
  const tags = Array.from({ length: n }, (_, i) => String(first + i));
  s.lastIssued = first + n - 1;
  return tags;
});
const lock = vi.fn(async (_tx: unknown) => {
  h.log.push("lockAssetTagSeries");
  return h.state.series ? { ...h.state.series } : null;
});

vi.mock("@/lib/equipment/asset-number", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/equipment/asset-number")>()),
  lockAssetTagSeries: (t: unknown) => lock(t),
  allocateAssetTags: (t: unknown, n: number) => allocate(t, n),
  readAssetTagSeries: async () => {
    h.log.push("readAssetTagSeries");
    return h.state.series ? { ...h.state.series } : null;
  },
  maxSeriesTagInDb: async () => {
    h.log.push("maxSeriesTagInDb");
    return null;
  },
}));

let qrCounter = 0;
vi.mock("@/lib/equipment/qr", () => ({
  generateUniqueEqQrCode: vi.fn(async (_db?: unknown) => `QR-TEST-${++qrCounter}`),
}));

vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: vi.fn(async (params: Record<string, unknown>, db: unknown) => {
    h.log.push("audit");
    const call = h.db.audit.length + 1;
    if (h.hooks.auditThrowsOnCall === call) throw new Error("audit selhal");
    h.db.audit.push({ params, db });
  }),
  logEquipmentAuditSafe: vi.fn(async () => undefined),
}));

// Transakce: při chybě se in-memory stav vrátí (rollback), jinak zůstane.
vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => {
      const snapshot = structuredClone({ ...h.db, audit: [] });
      const auditLen = h.db.audit.length;
      const series = h.state.series ? { ...h.state.series } : null;
      try {
        return await fn(tx);
      } catch (e) {
        Object.assign(h.db, { ...snapshot, audit: h.db.audit.slice(0, auditLen) });
        h.state.series = series;
        throw e;
      }
    }),
  },
}));

import type { PrismaTransactionClient } from "@/lib/db";
import { prisma } from "@/lib/db";
import { planBaselineImport } from "./plan";
import { loadBaselineContext } from "./load";
import { applyBaselineBatch, applyBaselineImport, BASELINE_BATCH_SIZE, sortBaselineRowsForApply } from "./apply";
import { generateUniqueEqQrCode } from "@/lib/equipment/qr";
import type { BaselineRow } from "./types";

const TX = tx as unknown as PrismaTransactionClient;
const USER = 3;
const FILE = "prevzeti-test.xlsx";

function row(p: Partial<BaselineRow> & Pick<BaselineRow, "action" | "rowNumber">): BaselineRow {
  return {
    source: `t:${p.rowNumber}`,
    assetTag: null,
    name: null,
    category: null,
    quantity: null,
    oldQuantity: null,
    unitPrice: null,
    purchaseDate: null,
    inServiceDate: null,
    costCenter: null,
    glAccount: null,
    roomCode: null,
    document: null,
    supplier: null,
    reason: null,
    date: null,
    note: null,
    ...p,
  };
}

function item(p: Partial<Rec> & { id: number }): Rec {
  return {
    asset_tag: null,
    name: `Položka ${p.id}`,
    category_id: 7,
    status: "skladem",
    room_id: null,
    quantity: 1,
    purchase_price: null,
    purchase_date: null,
    in_service_date: null,
    cost_center: null,
    gl_account: null,
    invoice_number: null,
    supplier: null,
    origin_note: null,
    disposed_at: null,
    disposal_reason: null,
    disposal_document: null,
    qr_code: null,
    location: null,
    ...p,
  };
}

const all = (rows: BaselineRow[]) => new Set(rows.map((r) => r.rowNumber));
const find = (id: number) => h.db.items.find((i) => i.id === id)!;

beforeEach(() => {
  vi.clearAllMocks();
  h.log.length = 0;
  h.hooks.beforeUpdateMany = null;
  h.hooks.auditThrowsOnCall = null;
  h.state.series = { start: 140000, lastIssued: null };
  qrCounter = 0;
  Object.assign(h.db, {
    items: [],
    rooms: [
      { id: 1, code: "9001", name: "Testovací sklad", is_active: true },
      { id: 2, code: "9002", name: "Testovací kancelář", is_active: true },
    ],
    categories: [{ id: 7, name: "Nábytek", is_active: true }],
    assignments: [],
    history: [],
    pool: [],
    audit: [],
    nextId: 1000,
  });
});

describe("applyBaselineImport — opakované spuštění (Review Focus 1)", () => {
  it("podruhé nic neprovede a nic nezaloží znovu", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    const rows = [
      row({ rowNumber: 2, action: "doplnit", assetTag: "900001", unitPrice: "100.00", glAccount: "501700" }),
      row({
        rowNumber: 3,
        action: "zalozit",
        source: "nalez:1",
        name: "Židle testovací",
        category: "Nábytek",
        roomCode: "9001",
        date: "2026-09-30",
        note: "Nález z inventury",
      }),
    ];

    const first = await applyBaselineImport(rows, all(rows), USER, FILE);
    expect(first).toEqual({ applied: 2, skipped: [], partial: [], failedBatch: null });
    expect(tx.equipment_items.create).toHaveBeenCalledTimes(1);
    expect(find(1).purchase_price).toBe("100.00");
    expect(h.db.history).toHaveLength(1);

    const second = await applyBaselineImport(rows, all(rows), USER, FILE);
    expect(second.applied).toBe(0);
    expect(second.failedBatch).toBeNull();
    expect(second.skipped).toEqual([
      { rowNumber: 2, reason: "Beze změny — už provedeno" },
      { rowNumber: 3, reason: "Beze změny — už provedeno" },
    ]);
    expect(tx.equipment_items.create).toHaveBeenCalledTimes(1);
    expect(h.db.items).toHaveLength(2);
    expect(h.db.history).toHaveLength(1);
    // Druhé spuštění nic nezměnilo → žádný další souhrnný audit.
    expect(h.db.audit).toHaveLength(1);
  });
});

describe("applyBaselineBatch — položka změněná mezi náhledem a provedením (Review Focus 2)", () => {
  it("cena zadaná po náhledu → přeskočeno s důvodem, cena se nepřepíše", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    const rows = [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", unitPrice: "100.00" })];
    const preview = planBaselineImport(rows, await loadBaselineContext(TX));
    expect(preview.rows[0].state).toBe("apply");

    find(1).purchase_price = "250.00"; // mezitím někdo zadal cenu

    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.applied).toEqual([]);
    expect(res.skipped).toHaveLength(1);
    expect(res.skipped[0].rowNumber).toBe(2);
    expect(res.skipped[0].reason).toContain("Pořizovací cena");
    expect(find(1).purchase_price).toBe("250.00");
    expect(h.db.audit).toHaveLength(0);
  });

  it("dvě pole, jedno mezitím vyplněné jinak → prázdné se doplní, řádek se vrátí jako částečně provedený", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    const rows = [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", unitPrice: "100.00", costCenter: "1010" })];
    expect(planBaselineImport(rows, await loadBaselineContext(TX)).rows[0].conflicts).toEqual([]);

    find(1).purchase_price = "250.00"; // mezitím někdo zadal jinou cenu

    const res = await applyBaselineImport(rows, all(rows), USER, FILE);

    expect(res.applied).toBe(1);
    expect(res.skipped).toEqual([]);
    expect(res.partial).toEqual([
      { rowNumber: 2, reason: "Částečně provedeno — Pořizovací cena: v aplikaci 250,00 Kč, v balíčku 100,00 Kč" },
    ]);
    expect(find(1)).toMatchObject({ purchase_price: "250.00", cost_center: "1010" });
    const auditRow = (h.db.audit[0].params.detail as { rows: Record<string, unknown>[] }).rows[0];
    expect(auditRow.changes).toEqual({ cost_center: { from: null, to: "1010" } });
    expect(auditRow.conflicts).toEqual(["Pořizovací cena: v aplikaci 250,00 Kč, v balíčku 100,00 Kč"]);
  });

  it("změna těsně před zápisem (podmíněný zápis) → „Položka se mezitím změnila“", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    h.hooks.beforeUpdateMany = () => {
      find(1).purchase_price = "250.00";
    };
    const rows = [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", unitPrice: "100.00" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.applied).toEqual([]);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Položka se mezitím změnila" }]);
    expect(find(1).purchase_price).toBe("250.00");
  });

  it("místnost zadaná těsně před zápisem → umístění přeskočeno, bez historie", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    h.hooks.beforeUpdateMany = () => {
      find(1).room_id = 2;
    };
    const rows = [row({ rowNumber: 2, action: "umistit", assetTag: "900001", roomCode: "9001", date: "2026-09-30" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Položka se mezitím změnila" }]);
    expect(find(1).room_id).toBe(2);
    expect(h.db.history).toHaveLength(0);
  });

  it("vyřazení přiřazené položky (přiřazení vzniklo před zápisem) → přeskočeno, stav beze změny", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    h.hooks.beforeUpdateMany = () => {
      h.db.assignments.push({ id: 50, equipment_id: 1, returned_at: null });
    };
    const rows = [row({ rowNumber: 2, action: "vyradit", assetTag: "900001", date: "2026-09-30", reason: "Nefunkční" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Položka se mezitím změnila" }]);
    expect(find(1).status).toBe("skladem");
  });
});

describe("applyBaselineBatch — text jen z mezer a dva řádky téže položky", () => {
  it("středisko jen z mezer se bere jako prázdné i při zápisu → doplní se, audit nese skutečnou starou hodnotu", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", cost_center: "   ", origin_note: " " }));
    const rows = [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", costCenter: "1010", note: "Z evidence" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(res.skipped).toEqual([]);
    expect(res.applied.map((r) => r.rowNumber)).toEqual([2]);
    expect(find(1)).toMatchObject({ cost_center: "1010", origin_note: "Z evidence" });
    const auditRow = (h.db.audit[0].params.detail as { rows: { changes: Record<string, unknown> }[] }).rows[0];
    expect(auditRow.changes).toEqual({
      cost_center: { from: "   ", to: "1010" },
      origin_note: { from: " ", to: "Z evidence" },
    });
  });

  it("text jen z mezer, který se těsně před zápisem změnil → „Položka se mezitím změnila“, nepřepíše se", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", cost_center: "  " }));
    h.hooks.beforeUpdateMany = () => {
      find(1).cost_center = "2020";
    };
    const rows = [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", costCenter: "1010" })];
    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Položka se mezitím změnila" }]);
    expect(find(1).cost_center).toBe("2020");
  });

  it("dvě opravy kusů téže položky v jedné dávce → druhá přeskočena s odkazem na první řádek", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", quantity: 4 }));
    const rows = [
      row({ rowNumber: 2, action: "kusy", assetTag: "900001", quantity: 6, oldQuantity: 4 }),
      row({ rowNumber: 3, action: "kusy", assetTag: "900001", quantity: 8, oldQuantity: 4 }),
    ];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(res.applied.map((r) => r.rowNumber)).toEqual([2]);
    expect(res.skipped).toEqual([{ rowNumber: 3, reason: "Položku už změnil jiný řádek balíčku (řádek 2)" }]);
    expect(find(1).quantity).toBe(6);
  });

  it("oprava kusů a vyřazení téže položky v jedné dávce → vyřazení přeskočeno s odkazem na opravu kusů", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", quantity: 4 }));
    const rows = [
      row({ rowNumber: 5, action: "vyradit", assetTag: "900001", quantity: 4, date: "2026-09-30" }),
      row({ rowNumber: 7, action: "kusy", assetTag: "900001", quantity: 3, oldQuantity: 4 }),
    ];

    const res = await applyBaselineImport(rows, all(rows), USER, FILE);

    expect(res.applied).toBe(1);
    expect(res.skipped).toEqual([{ rowNumber: 5, reason: "Položku už změnil jiný řádek balíčku (řádek 7)" }]);
    expect(find(1)).toMatchObject({ quantity: 3, status: "skladem" });
  });
});

describe("applyBaselineBatch — založení a číselná řada", () => {
  it("bez čísla: zámek řady jako první příkaz, jedno přidělení pro všechny řádky bez čísla", async () => {
    const rows = [
      row({ rowNumber: 2, action: "zalozit", source: "nalez:1", name: "Stůl A", category: "Nábytek" }),
      row({ rowNumber: 3, action: "zalozit", source: "nalez:2", name: "Stůl B", category: "Nábytek", roomCode: "9002" }),
      row({ rowNumber: 4, action: "zalozit", source: "evidence:1", assetTag: "120000", name: "Skříň", category: "Nábytek" }),
    ];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(h.log[0]).toBe("lockAssetTagSeries");
    expect(allocate).toHaveBeenCalledTimes(1);
    expect(allocate).toHaveBeenCalledWith(TX, 2);
    expect(res.applied.map((r) => r.rowNumber)).toEqual([2, 3, 4]);
    const created = h.db.items.map((i) => [i.asset_tag, i.name]);
    expect(created).toEqual([
      ["140000", "Stůl A"],
      ["140001", "Stůl B"],
      ["120000", "Skříň"],
    ]);
    expect(res.applied[0].itemId).toBe(h.db.items[0].id);
    expect(res.applied[0].changes.asset_tag).toEqual({ from: null, to: "140000" });
  });

  it("založí položku se všemi poli, značkou importu a historií první umístění", async () => {
    const rows = [
      row({
        rowNumber: 2,
        action: "zalozit",
        source: "zarazeni:DOK-1:1",
        name: "Monitor testovací",
        category: "Nábytek",
        quantity: 2,
        unitPrice: "1234.50",
        purchaseDate: "2026-11-05",
        inServiceDate: "2026-11-10",
        costCenter: "1010",
        glAccount: "501700",
        roomCode: "9001",
        document: "DOK-1",
        supplier: "Dodavatel s.r.o.",
        date: "2026-11-10",
        note: "Zařazení 11/2026",
      }),
    ];
    await applyBaselineBatch(TX, rows, USER, FILE);

    expect(h.db.items).toHaveLength(1);
    expect(h.db.items[0]).toMatchObject({
      asset_tag: "140000",
      qr_code: "QR-TEST-1",
      name: "Monitor testovací",
      category_id: 7,
      quantity: 2,
      purchase_price: "1234.50",
      purchase_date: new Date("2026-11-05T00:00:00Z"),
      in_service_date: new Date("2026-11-10T00:00:00Z"),
      cost_center: "1010",
      gl_account: "501700",
      invoice_number: "DOK-1",
      supplier: "Dodavatel s.r.o.",
      origin_note: "[import:zarazeni:DOK-1:1]\nZařazení 11/2026",
      status: "skladem",
      room_id: 1,
    });
    // Unikátnost QR se ověřuje na spojení transakce.
    expect(generateUniqueEqQrCode).toHaveBeenCalledWith(TX);
    expect(h.db.history).toHaveLength(1);
    expect(h.db.history[0]).toMatchObject({
      equipment_id: h.db.items[0].id,
      from_room_id: null,
      to_room_id: 1,
      transferred_by: USER,
      source: "import",
      transferred_at: new Date("2026-11-10T00:00:00Z"),
    });
  });

  it("dávka bez založení řadu nezamyká", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    await applyBaselineBatch(TX, [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", costCenter: "1010" })], USER, FILE);
    expect(lock).not.toHaveBeenCalled();
    expect(allocate).not.toHaveBeenCalled();
  });

  it("ruční číslo, které je ve fondu QR → přeskočeno, nic nezaloženo", async () => {
    h.db.pool.push({ id: 5, asset_tag: "120000" });
    const rows = [row({ rowNumber: 2, action: "zalozit", source: "evidence:1", assetTag: "120000", name: "Skříň", category: "Nábytek" })];
    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Inventární číslo už existuje" }]);
    expect(h.db.items).toHaveLength(0);
  });

  it("bez nastavené řady → přeskočeno s důvodem, nic nezaloženo ani nepřiděleno (Review Focus 5)", async () => {
    h.state.series = null;
    const rows = [row({ rowNumber: 2, action: "zalozit", source: "nalez:1", name: "Stůl", category: "Nábytek" })];
    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Číselná řada inventárních čísel není nastavená" }]);
    expect(allocate).not.toHaveBeenCalled();
    expect(h.db.items).toHaveLength(0);
  });
});

describe("applyBaselineBatch — místnosti", () => {
  it("presunout: přesun s protokolem, historie s datem 30. 9. 2026", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", room_id: 1 }));
    const rows = [row({ rowNumber: 2, action: "presunout", assetTag: "900001", roomCode: "9002", date: "2026-09-30" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(res.applied.map((r) => r.rowNumber)).toEqual([2]);
    expect(find(1).room_id).toBe(2);
    expect(h.db.history).toHaveLength(1);
    const hist = h.db.history[0];
    expect(hist).toMatchObject({
      equipment_id: 1,
      from_room_id: 1,
      to_room_id: 2,
      transferred_by: USER,
      source: "bulk",
      notes: "Inventura k 30. 9. 2026",
    });
    expect(hist.transferred_at).toEqual(new Date("2026-09-30T00:00:00Z"));
    expect(hist.protocol_number).toBe(`PM-2026-${hist.id}`);
  });

  it("umistit: první umístění bez protokolu, historie „import“ s datem a poznámkou řádku", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    const rows = [
      row({ rowNumber: 2, action: "umistit", assetTag: "900001", roomCode: "9001", date: "2026-09-30", note: "Inventura sklad" }),
    ];

    await applyBaselineBatch(TX, rows, USER, FILE);

    expect(find(1).room_id).toBe(1);
    expect(find(1).location).toBeNull();
    expect(h.db.history).toEqual([
      expect.objectContaining({
        equipment_id: 1,
        from_room_id: null,
        to_room_id: 1,
        source: "import",
        notes: "Inventura sklad",
        transferred_at: new Date("2026-09-30T00:00:00Z"),
      }),
    ]);
    expect(h.db.history[0].protocol_number).toBeUndefined();
  });

  it("dávka čte celý snímek: číslo v DB s mezerou i s úzkou mezerou se najde", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900 001" }), item({ id: 2, asset_tag: "900\u2009002" }));
    const rows = [
      row({ rowNumber: 2, action: "umistit", assetTag: "900001", roomCode: "9001", date: "2026-09-30" }),
      row({ rowNumber: 3, action: "umistit", assetTag: "900002", roomCode: "9001", date: "2026-09-30" }),
    ];
    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.applied.map((r) => r.rowNumber)).toEqual([2, 3]);
    expect(find(1).room_id).toBe(1);
    expect(find(2).room_id).toBe(1);
  });
});

describe("applyBaselineBatch — kusy a vyřazení", () => {
  it("kusy: podmíněně podle původního počtu", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", quantity: 4 }));
    const rows = [row({ rowNumber: 2, action: "kusy", assetTag: "900001", quantity: 6, oldQuantity: 4 })];
    const res = await applyBaselineBatch(TX, rows, USER, FILE);
    expect(res.applied).toHaveLength(1);
    expect(find(1).quantity).toBe(6);
  });

  it("vyradit: stav, datum, důvod, doklad; audit nese skutečné staré hodnoty", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", disposal_document: "  " }));
    const rows = [
      row({ rowNumber: 2, action: "vyradit", assetTag: "900001", date: "2026-09-30", reason: "Nefunkční", document: "Protokol 1" }),
    ];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(find(1)).toMatchObject({
      status: "vyřazeno",
      disposed_at: new Date("2026-09-30T00:00:00Z"),
      disposal_reason: "Nefunkční",
      disposal_document: "Protokol 1",
    });
    expect(res.applied[0].changes.disposal_reason).toEqual({ from: null, to: "Nefunkční" });
    expect(res.applied[0].changes.disposal_document).toEqual({ from: "  ", to: "Protokol 1" });
    const auditRows = (h.db.audit[0].params.detail as { rows: { changes: Record<string, unknown> }[] }).rows;
    expect(auditRows[0].changes.disposal_document).toEqual({ from: "  ", to: "Protokol 1" });
  });

  it("vyradit s jiným neprázdným důvodem v aplikaci → přeskočeno s názvem pole, nic nezapsáno", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001", disposal_reason: "Starý text" }));
    const rows = [row({ rowNumber: 2, action: "vyradit", assetTag: "900001", date: "2026-09-30", reason: "Nefunkční" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(res.applied).toEqual([]);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Důvod vyřazení: v aplikaci Starý text, v balíčku Nefunkční" }]);
    expect(find(1)).toMatchObject({ status: "skladem", disposal_reason: "Starý text", disposed_at: null });
    expect(tx.equipment_items.updateMany).not.toHaveBeenCalled();
  });

  it("vyradit: důvod zapsaný těsně před zápisem → „Položka se mezitím změnila“, nepřepíše se", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    h.hooks.beforeUpdateMany = () => {
      find(1).disposal_reason = "Mezitím zadaný";
    };
    const rows = [row({ rowNumber: 2, action: "vyradit", assetTag: "900001", date: "2026-09-30", reason: "Nefunkční" })];

    const res = await applyBaselineBatch(TX, rows, USER, FILE);

    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Položka se mezitím změnila" }]);
    expect(find(1)).toMatchObject({ status: "skladem", disposal_reason: "Mezitím zadaný" });
  });

  it("doplnit a vyradit téže položky: doplnění proběhne dřív (pořadí akcí)", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    const rows = [
      row({ rowNumber: 2, action: "vyradit", assetTag: "900001", date: "2026-09-30", reason: "Nefunkční" }),
      row({ rowNumber: 3, action: "doplnit", assetTag: "900001", unitPrice: "80.00" }),
    ];
    expect(sortBaselineRowsForApply(rows).map((r) => r.rowNumber)).toEqual([3, 2]);

    const res = await applyBaselineImport(rows, all(rows), USER, FILE);
    expect(res).toEqual({ applied: 2, skipped: [], partial: [], failedBatch: null });
    expect(find(1)).toMatchObject({ purchase_price: "80.00", status: "vyřazeno" });
  });
});

describe("audit a dávky", () => {
  it("souhrnný audit item_baseline_import v téže transakci", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    const rows = [
      row({ rowNumber: 2, action: "doplnit", assetTag: "900001", unitPrice: "100.00" }),
      row({ rowNumber: 3, action: "doplnit", assetTag: "999999", unitPrice: "5.00" }),
    ];

    await applyBaselineBatch(TX, rows, USER, FILE);

    expect(h.db.audit).toHaveLength(1);
    const { params, db } = h.db.audit[0];
    expect(db).toBe(TX);
    expect(params).toMatchObject({
      userId: USER,
      action: "item_baseline_import",
      tableName: "equipment_items",
      detail: {
        fileName: FILE,
        counts: { applied: { doplnit: 1 }, skipped: 1 },
        rows: [{ rowNumber: 2, action: "doplnit", itemId: 1, changes: { purchase_price: { from: null, to: "100.00" } } }],
      },
    });
    // Audit je až po zápisech dávky.
    expect(h.log.lastIndexOf("audit")).toBeGreaterThan(h.log.lastIndexOf("equipment_items.updateMany"));
  });

  it("selhání auditu vrátí celou dávku (bez auditu se nic neprovede)", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }));
    h.hooks.auditThrowsOnCall = 1;
    const rows = [row({ rowNumber: 2, action: "doplnit", assetTag: "900001", unitPrice: "100.00" })];

    const res = await applyBaselineImport(rows, all(rows), USER, FILE);

    expect(res.failedBatch).toBe(1);
    expect(res.applied).toBe(0);
    expect(res.partial).toEqual([]);
    expect(res.skipped).toEqual([{ rowNumber: 2, reason: "Neprovedeno — zápis se zastavil na chybě v dávce 1" }]);
    expect(find(1).purchase_price).toBeNull();
  });

  it("dávky po BASELINE_BATCH_SIZE, každá ve vlastní transakci; chyba dávky zastaví další, předchozí zůstanou", async () => {
    const n = BASELINE_BATCH_SIZE + 5;
    const rows: BaselineRow[] = [];
    for (let i = 0; i < n; i++) {
      h.db.items.push(item({ id: i + 1, asset_tag: String(900001 + i) }));
      rows.push(row({ rowNumber: i + 2, action: "doplnit", assetTag: String(900001 + i), costCenter: "1010" }));
    }
    h.hooks.auditThrowsOnCall = 2;

    const res = await applyBaselineImport(rows, all(rows), USER, FILE);

    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(vi.mocked(prisma.$transaction).mock.calls[0][1]).toMatchObject({ timeout: 60000 });
    expect(res.applied).toBe(BASELINE_BATCH_SIZE);
    expect(res.failedBatch).toBe(2);
    expect(res.skipped).toHaveLength(5);
    expect(h.db.items.filter((i) => i.cost_center === "1010")).toHaveLength(BASELINE_BATCH_SIZE);
  });

  it("provede jen vybrané řádky", async () => {
    h.db.items.push(item({ id: 1, asset_tag: "900001" }), item({ id: 2, asset_tag: "900002" }));
    const rows = [
      row({ rowNumber: 2, action: "doplnit", assetTag: "900001", costCenter: "1010" }),
      row({ rowNumber: 3, action: "doplnit", assetTag: "900002", costCenter: "1010" }),
    ];
    const res = await applyBaselineImport(rows, new Set([3]), USER, FILE);
    expect(res.applied).toBe(1);
    expect(find(1).cost_center).toBeNull();
    expect(find(2).cost_center).toBe("1010");
  });
});
