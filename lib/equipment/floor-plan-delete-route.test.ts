import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const state = {
    admin: true,
    drawnRooms: [] as { code: string; is_active: boolean | null }[],
    plan: { id: 3, is_active: true } as { id: number; is_active: boolean } | null,
  };
  const tx = {
    equipment_rooms: {
      // Dotaz na zakreslené místnosti (polygon_json není null) vs. na ty, které se odpojí.
      findMany: vi.fn(async (args: { where: { polygon_json?: unknown } }) =>
        args.where.polygon_json ? state.drawnRooms : [{ id: 11 }]
      ),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    equipment_floor_plans: { update: vi.fn(async () => ({})) },
  };
  const audit = vi.fn<(params: unknown, db?: unknown) => Promise<void>>(async () => undefined);
  const transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  return { state, tx, audit, transaction };
});

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "1" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async () => h.state.admin),
  canReadEquipment: vi.fn(async () => true),
  getAccessibleCategoryIds: vi.fn(async () => null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_floor_plans: { findUnique: vi.fn(async () => h.state.plan) },
    equipment_rooms: { count: vi.fn(async () => h.state.drawnRooms.length) },
    $transaction: h.transaction,
  },
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: (p: unknown, db?: unknown) => h.audit(p, db),
  logEquipmentAuditSafe: vi.fn(async () => undefined),
}));

import { DELETE } from "@/app/api/equipment/floor-plans/[id]/route";

const del = (id = "3") =>
  DELETE(new Request(`http://x/api/equipment/floor-plans/${id}`, { method: "DELETE" }) as never, {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  h.state.admin = true;
  h.state.drawnRooms = [];
  h.state.plan = { id: 3, is_active: true };
  h.transaction.mockClear();
  h.audit.mockClear();
  h.tx.equipment_rooms.updateMany.mockClear();
  h.tx.equipment_floor_plans.update.mockClear();
});

describe("DELETE /api/equipment/floor-plans/[id]", () => {
  it("plánek se zakreslenými místnostmi odmítne 409, vyjmenuje je (i neaktivní) a nic nezmění", async () => {
    h.state.drawnRooms = [
      { code: "1001", is_active: true },
      { code: "1002", is_active: false },
    ];
    const res = await del();
    expect(res.status).toBe(409);
    const { error } = await res.json();
    expect(error).toContain("1001");
    expect(error).toContain("1002 (neaktivní)");
    expect(h.tx.equipment_rooms.updateMany).not.toHaveBeenCalled();
    expect(h.tx.equipment_floor_plans.update).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("plánek bez zakreslených místností vypne a odpojí místnosti bez obrysu, s auditem v transakci", async () => {
    const res = await del();
    expect(res.status).toBe(200);
    // Odpojí jen místnosti bez obrysu — obrys zakreslený mezitím (souběh) se tak neztratí.
    expect(h.tx.equipment_rooms.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { floor_plan_id: 3, polygon_json: null },
        data: expect.not.objectContaining({ polygon_json: null }),
      })
    );
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "floor_plan_deactivate", oldValues: { is_active: true } }), h.tx);
  });

  it("neexistující plánek 404, bez práva 403", async () => {
    h.state.plan = null;
    expect((await del()).status).toBe(404);
    h.state.admin = false;
    expect((await del()).status).toBe(403);
  });
});
