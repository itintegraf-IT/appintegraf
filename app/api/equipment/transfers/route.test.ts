import { beforeEach, describe, expect, it, vi } from "vitest";

/** Route přesunu: chyby přesunu → 400 s českou doménovou hláškou, jinak 500 s obecným textem. */
const h = vi.hoisted(() => ({
  transferOne: vi.fn(),
  transferMany: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "3" } })) }));
vi.mock("@/lib/equipment/access", () => ({ canWriteEquipment: vi.fn(async () => true) }));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: {
      findMany: vi.fn(async (args: { where: { id: { in: number[] } } }) =>
        args.where.id.in.map((id) => ({ id, category_id: 7 }))
      ),
    },
  },
}));
vi.mock("@/lib/equipment/room-transfer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/equipment/room-transfer")>()),
  transferEquipmentToRoom: h.transferOne,
  transferManyEquipmentToRoom: h.transferMany,
}));

import { POST } from "@/app/api/equipment/transfers/route";
import { RoomTransferError } from "@/lib/equipment/room-transfer";

const SENTINEL = "SENTINEL: Duplicate entry 'x' for key 'tajny_index'";

function call(body: Record<string, unknown>) {
  return POST(
    new Request("http://x/api/equipment/transfers", { method: "POST", body: JSON.stringify(body) }) as never
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/equipment/transfers — chyby", () => {
  it("jedna položka, doménová chyba → 400 s její hláškou", async () => {
    h.transferOne.mockRejectedValueOnce(new RoomTransferError("Položka už je v této místnosti", 11));
    const res = await call({ equipment_id: 11, to_room_id: 80 });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Položka už je v této místnosti" });
  });

  it("jedna položka, nečekaná chyba → 500 s obecným textem, text výjimky klientovi nejde", async () => {
    h.transferOne.mockRejectedValueOnce(new Error(SENTINEL));
    const res = await call({ equipment_id: 11, to_room_id: 80 });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "Přesun se nepodařilo uložit. Nic se nezměnilo." });
    expect(text).not.toContain("SENTINEL");
    expect(console.error).toHaveBeenCalled();
  });

  it("víc položek, doménová chyba → 400 s číslem položky a tím, co se stihlo přesunout", async () => {
    const err = new RoomTransferError("Vyřazený majetek nelze přesouvat", 12);
    err.transferredBefore = 1;
    h.transferMany.mockRejectedValueOnce(err);
    const res = await call({ equipment_ids: [11, 12, 13], to_room_id: 80 });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: "Vyřazený majetek nelze přesouvat (položka #12). Přesunuto před chybou: 1, další položky zůstaly na místě.",
    });
  });

  it("víc položek, nečekaná chyba → 500, netvrdí „nic se nezměnilo“", async () => {
    h.transferMany.mockRejectedValueOnce(new Error(SENTINEL));
    const res = await call({ equipment_ids: [11, 12], to_room_id: 80 });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      error: "Přesun se nepodařilo dokončit. Položky před chybou se mohly přesunout — zkontrolujte jejich místnost.",
    });
    expect(text).not.toContain("SENTINEL");
  });
});
