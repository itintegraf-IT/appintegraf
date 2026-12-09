import { beforeEach, describe, expect, it, vi } from "vitest";

/** Route umístění (sken): chyby přesunu → 400 s českou doménovou hláškou, jinak 500 s obecným textem. */
const h = vi.hoisted(() => ({ transferOne: vi.fn() }));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "3" } })) }));
vi.mock("@/lib/equipment/access", () => ({ canWriteEquipment: vi.fn(async () => true) }));
vi.mock("@/lib/db", () => ({
  prisma: { equipment_items: { findUnique: vi.fn(async () => ({ category_id: 7 })) } },
}));
vi.mock("@/lib/equipment/room-transfer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/equipment/room-transfer")>()),
  transferEquipmentToRoom: h.transferOne,
}));

import { POST } from "@/app/api/equipment/placement/route";
import { RoomTransferError } from "@/lib/equipment/room-transfer";

function call() {
  return POST(
    new Request("http://x/api/equipment/placement", {
      method: "POST",
      body: JSON.stringify({ equipment_id: 11, room_id: 80 }),
    }) as never
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/equipment/placement — chyby", () => {
  it("doménová chyba → 400 s její hláškou", async () => {
    h.transferOne.mockRejectedValueOnce(new RoomTransferError("Cílová místnost není aktivní", 11));
    const res = await call();
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Cílová místnost není aktivní" });
  });

  it("nečekaná chyba → 500 s obecným textem, text výjimky klientovi nejde", async () => {
    h.transferOne.mockRejectedValueOnce(new Error("SENTINEL: connection lost"));
    const res = await call();
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "Přesun se nepodařilo uložit. Nic se nezměnilo." });
    expect(text).not.toContain("SENTINEL");
    expect(console.error).toHaveBeenCalled();
  });
});
