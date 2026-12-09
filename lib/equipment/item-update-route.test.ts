import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const existing = {
    category_id: 2,
    in_service_date: null as Date | null,
    cost_center: "1050" as string | null,
    gl_account: null as string | null,
  };
  const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 5, ...data }));
  const audit = vi.fn<(p: Record<string, unknown>) => Promise<void>>(async () => undefined);
  const manage = vi.fn(async () => true);
  return { existing, update, audit, manage };
});

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "1" } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async () => false),
  canManageRegister: () => h.manage(),
  canReadEquipment: vi.fn(async () => true),
  canWriteEquipment: vi.fn(async () => true),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: {
      findUnique: vi.fn(async () => h.existing),
      update: (args: { data: Record<string, unknown> }) => h.update(args),
    },
    equipment_rooms: { findUnique: vi.fn(async () => null) },
  },
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAudit: vi.fn(async () => undefined),
  logEquipmentAuditSafe: (p: Record<string, unknown>) => h.audit(p),
}));

import { PUT } from "@/app/api/equipment/[id]/route";

const put = (body: Record<string, unknown>) =>
  PUT(
    new Request("http://x/api", {
      method: "PUT",
      body: JSON.stringify({ name: "Monitor", category_id: 2, ...body }),
    }) as never,
    { params: Promise.resolve({ id: "5" }) }
  );

beforeEach(() => {
  h.update.mockClear();
  h.audit.mockClear();
  h.manage.mockReset();
  h.manage.mockResolvedValue(true);
});

describe("PUT položky — účetní údaje", () => {
  it("správa evidence uloží zařazení, středisko a účet; audit nese staré i nové hodnoty", async () => {
    const res = await put({ in_service_date: "2026-11-12", cost_center: "1010", gl_account: "501700" });
    expect(res.status).toBe(200);
    const data = h.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ cost_center: "1010", gl_account: "501700" });
    expect((data.in_service_date as Date).toISOString()).toBe("2026-11-12T00:00:00.000Z");
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "item_update",
        oldValues: { in_service_date: null, cost_center: "1050", gl_account: null },
        detail: { in_service_date: "2026-11-12", cost_center: "1010", gl_account: "501700" },
      })
    );
  });

  it("neplatné středisko → 400 s field a nic se neuloží", async () => {
    const res = await put({ cost_center: "140" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Neznámé středisko", field: "cost_center" });
    expect(h.update).not.toHaveBeenCalled();
  });

  it("bez správy evidence server účetní pole ignoruje (ne 403), ani neplatná", async () => {
    h.manage.mockResolvedValue(false);
    const res = await put({ in_service_date: "2026-02-30", cost_center: "1010", gl_account: "x" });
    expect(res.status).toBe(200);
    const data = h.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("in_service_date");
    expect(data).not.toHaveProperty("cost_center");
    expect(data).not.toHaveProperty("gl_account");
  });

  it("pole chybějící v požadavku se nemění; origin_note a disposal_document formulář nemění", async () => {
    const res = await put({ gl_account: "501700", origin_note: "x", disposal_document: "y" });
    expect(res.status).toBe(200);
    const data = h.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ gl_account: "501700" });
    expect(data).not.toHaveProperty("cost_center");
    expect(data).not.toHaveProperty("in_service_date");
    expect(data).not.toHaveProperty("origin_note");
    expect(data).not.toHaveProperty("disposal_document");
  });

  it("beze změny účetních údajů audit nepíše jejich hodnoty", async () => {
    await put({ cost_center: "1050" });
    const call = h.audit.mock.calls[0][0];
    expect(call).not.toHaveProperty("oldValues");
    expect(call).not.toHaveProperty("detail");
  });
});
