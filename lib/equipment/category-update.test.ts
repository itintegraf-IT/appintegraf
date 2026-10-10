import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

// Skupina „Notebooky“, zodpovědná osoba id 12. Uživatel 1 = správce Majetku, 2 = Editor (účetní).
const EXISTING = {
  id: 7,
  name: "Notebooky",
  code: "NB",
  description: null,
  icon: null,
  is_active: true,
  responsible_user_id: 12,
};
const ADMIN = 1;
const EDITOR = 2;
let currentUser = EDITOR;

const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...EXISTING, ...data }));
const audit = vi.fn<(params: unknown) => Promise<void>>(async () => undefined);

vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_categories: {
      findUnique: vi.fn(async () => EXISTING),
      update: (args: { data: Record<string, unknown> }) => update(args),
    },
  },
}));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: String(currentUser) } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async (userId: number) => userId === ADMIN),
  canWriteEquipment: vi.fn(async () => true),
  canReadEquipment: vi.fn(async () => true),
}));
vi.mock("@/lib/equipment/audit", () => ({
  logEquipmentAuditSafe: (params: unknown) => audit(params),
}));

import { PATCH } from "@/app/api/equipment/categories/[id]/route";

const patch = (body: unknown) =>
  PATCH(new Request("http://x/api", { method: "PATCH", body: JSON.stringify(body) }) as never, {
    params: Promise.resolve({ id: "7" }),
  });

beforeEach(() => {
  currentUser = EDITOR;
  update.mockClear();
  audit.mockClear();
});

describe("PATCH skupiny majetku — zodpovědná osoba", () => {
  it("Editor ji změnit nesmí (rozdával by tím právo zápisu do celé skupiny)", async () => {
    const res = await patch({ responsible_user_id: 5 });
    expect(res.status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("správce ji změní a audit nese původní i novou hodnotu", async () => {
    currentUser = ADMIN;
    const res = await patch({ responsible_user_id: 5 });
    expect(res.status).toBe(200);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "category_update",
        detail: { responsible_user_id: 5 },
        oldValues: { responsible_user_id: 12 },
      })
    );
  });
});

describe("PATCH skupiny majetku — štítky a chyby uložení", () => {
  it("„Tisknout štítky“ jen jako ano/ne — text „false“ se neuloží jako zapnuto", async () => {
    currentUser = ADMIN;
    const res = await patch({ label_required: "false" });
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("vypnutí štítků se uloží", async () => {
    currentUser = ADMIN;
    expect((await patch({ label_required: false })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ label_required: false }) }));
  });

  it("příliš dlouhý text → 400, ne 500", async () => {
    currentUser = ADMIN;
    update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Value too long", { code: "P2000", clientVersion: "test" })
    );
    const res = await patch({ name: "x".repeat(101) });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: expect.stringMatching(/dlouh/) });
  });

  it("duplicitní kód → 409, jiná chyba → 500 se zápisem do logu", async () => {
    currentUser = ADMIN;
    update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" })
    );
    expect((await patch({ code: "MB" })).status).toBe(409);

    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    update.mockRejectedValueOnce(new Error("Unknown column"));
    expect((await patch({ name: "Notebooky a tablety" })).status).toBe(500);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
