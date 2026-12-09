import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const state = { items: 0, history: 0, sessions: 0 };
  const room = { id: 7, name: "Sklad", code: "1001" };
  const del = vi.fn(async () => room);
  const update = vi.fn(async () => room);
  const audit = vi.fn(async () => undefined);
  return { state, room, del, update, audit };
});

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "1" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async () => true),
  canManageRegister: vi.fn(async () => true),
  canReadEquipment: vi.fn(async () => true),
  getAccessibleCategoryIds: vi.fn(async () => null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_rooms: {
      findUnique: vi.fn(async () => h.room),
      delete: () => h.del(),
      update: () => h.update(),
    },
    equipment_items: { count: vi.fn(async () => h.state.items) },
    equipment_location_history: { count: vi.fn(async () => h.state.history) },
    equipment_inventory_room_sessions: { count: vi.fn(async () => h.state.sessions) },
  },
}));
vi.mock("@/lib/equipment/audit", () => ({ logEquipmentAuditSafe: () => h.audit() }));

import { DELETE } from "@/app/api/equipment/rooms/[id]/route";

const remove = () =>
  DELETE(new Request("http://x/api", { method: "DELETE" }) as never, { params: Promise.resolve({ id: "7" }) });

beforeEach(() => {
  h.state.items = 0;
  h.state.history = 0;
  h.state.sessions = 0;
  h.del.mockClear();
  h.update.mockClear();
  h.audit.mockClear();
});

describe("DELETE místnosti — záznamy z inventury", () => {
  it("místnost bez položek, historie a inventury se smaže", async () => {
    const res = await remove();
    expect(res.status).toBe(200);
    expect(h.del).toHaveBeenCalledTimes(1);
  });

  it("místnost s relací inventury se jen deaktivuje (jako s historií), nesmaže — ne 500 z cizího klíče", async () => {
    h.state.sessions = 2;
    const res = await remove();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deactivated: true });
    expect(h.del).not.toHaveBeenCalled();
    expect(h.update).toHaveBeenCalledTimes(1);
    expect(h.audit).toHaveBeenCalledTimes(1);
  });

  it("místnost s historií přesunů se deaktivuje jako dosud", async () => {
    h.state.history = 1;
    const res = await remove();
    expect(await res.json()).toEqual({ ok: true, deactivated: true });
    expect(h.del).not.toHaveBeenCalled();
  });
});
