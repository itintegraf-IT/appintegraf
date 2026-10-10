import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const h = vi.hoisted(() => {
  const room = {
    id: 7,
    name: "Sklad",
    code: "1001",
    building: null as string | null,
    floor: null as string | null,
    floor_plan_id: null as number | null,
    polygon_json: null as string | null,
  };
  const plans: Record<number, { floor_label: string | null; building: string | null; is_active: boolean }> = {
    3: { floor_label: "1. NP", building: "A", is_active: true },
    5: { floor_label: "2. NP", building: "A", is_active: false },
  };
  const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...room, ...data }));
  return { room, plans, update };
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
      update: (args: { data: Record<string, unknown> }) => h.update(args),
    },
    equipment_floor_plans: {
      findUnique: vi.fn(async (args: { where: { id: number } }) => h.plans[args.where.id] ?? null),
    },
  },
}));
vi.mock("@/lib/equipment/audit", () => ({ logEquipmentAuditSafe: vi.fn(async () => undefined) }));

import { PATCH } from "@/app/api/equipment/rooms/[id]/route";

const patch = (body: unknown) =>
  PATCH(new Request("http://x/api", { method: "PATCH", body: JSON.stringify(body) }) as never, {
    params: Promise.resolve({ id: "7" }),
  });

beforeEach(() => {
  h.update.mockClear();
});

describe("PATCH místnosti — plánek", () => {
  it("neplatné ID plánku → 400 a místnost se z plánku neodpojí", async () => {
    const res = await patch({ floor_plan_id: "abc" });
    expect(res.status).toBe(400);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("neexistující nebo neaktivní plánek → 400", async () => {
    expect((await patch({ floor_plan_id: 99 })).status).toBe(400);
    expect((await patch({ floor_plan_id: 5 })).status).toBe(400);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("aktivní plánek projde a doplní prázdné patro a budovu", async () => {
    const res = await patch({ floor_plan_id: 3 });
    expect(res.status).toBe(200);
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ floor_plan_id: 3, floor: "1. NP", building: "A" }) })
    );
  });

  it("odpojení od plánku (null) zůstává povolené", async () => {
    expect((await patch({ floor_plan_id: null })).status).toBe(200);
  });
});

describe("PATCH místnosti — chyby uložení", () => {
  it("duplicitní kód → 409 s českou hláškou", async () => {
    h.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" })
    );
    const res = await patch({ code: "1002" });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ error: expect.stringMatching(/kód/i) });
  });

  it("příliš dlouhý text → 400 s českou hláškou, ne 500", async () => {
    h.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Value too long", { code: "P2000", clientVersion: "test" })
    );
    const res = await patch({ name: "x".repeat(151) });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: expect.stringMatching(/dlouh/) });
  });

  it("jiná chyba → 500 a zápis do logu (ne „duplicitní kód?“)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.update.mockRejectedValueOnce(new Error("Unknown column"));
    const res = await patch({ name: "Sklad nový" });
    expect(res.status).toBe(500);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
