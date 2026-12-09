import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 1 = zodpovědný za skupinu 3 (čtení jen své skupiny), 2 = cizí skupina, 9 = správa evidence, 5 = bez přístupu.
type Row = Record<string, unknown>;

const h = vi.hoisted(() => {
  const state: { user: number | null } = { user: 1 };
  const t: Record<string, Row[]> = {};
  const byId = (table: string, id: unknown) => (t[table] ?? []).find((r) => r.id === id) ?? null;
  const user = (id: unknown) => {
    const u = byId("users", id);
    return u ? { first_name: u.first_name, last_name: u.last_name } : null;
  };
  const inventory = (r: Row) => {
    const c = byId("campaigns", r.campaign_id);
    return {
      ...r,
      assigned_user: user(r.assigned_user_id),
      campaign: c ? { ...c, manager: user(c.manager_user_id) } : null,
    };
  };
  const line = (r: Row) => ({
    ...r,
    equipment_items: byId("items", r.equipment_id),
    expected_room: byId("rooms", r.expected_room_id),
    found_room: byId("rooms", r.found_room_id),
    users_scanned: user(r.scanned_by),
  });
  const idMatch = (cond: unknown, v: unknown) =>
    cond != null && typeof cond === "object" ? ((cond as { in: unknown[] }).in ?? []).includes(v) : cond === v;
  const prisma = {
    equipment_inventories: {
      findUnique: vi.fn(async (a: { where: { id: number } }) => {
        const r = byId("inventories", a.where.id);
        return r ? inventory(r) : null;
      }),
      findMany: vi.fn(async (a: { where: { campaign_id: number } }) =>
        (t.inventories ?? []).filter((r) => r.campaign_id === a.where.campaign_id).map(inventory)
      ),
    },
    equipment_inventory_campaigns: {
      findUnique: vi.fn(async (a: { where: { id: number } }) => {
        const c = byId("campaigns", a.where.id);
        return c ? { ...c, manager: user(c.manager_user_id) } : null;
      }),
    },
    equipment_categories: {
      findUnique: vi.fn(async (a: { where: { id: number } }) => byId("categories", a.where.id)),
      findMany: vi.fn(async (a: { where: { id: { in: number[] } } }) =>
        (t.categories ?? []).filter((c) => a.where.id.in.includes(c.id as number))
      ),
    },
    equipment_inventory_lines: {
      findMany: vi.fn(async (a: { where: { inventory_id: unknown } }) =>
        (t.lines ?? []).filter((r) => idMatch(a.where.inventory_id, r.inventory_id)).map(line)
      ),
    },
    users: {
      findMany: vi.fn(async (a: { where: { id: { in: number[] } } }) =>
        (t.users ?? []).filter((u) => a.where.id.in.includes(u.id as number))
      ),
    },
  };
  return { state, t, prisma };
});

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (h.state.user == null ? null : { user: { id: String(h.state.user) } })),
}));
vi.mock("@/lib/equipment/access", () => ({
  canReadEquipment: vi.fn(async (userId: number, categoryId?: number) => {
    if (userId === 9) return true;
    if (userId === 5) return false;
    if (categoryId == null) return true;
    return (userId === 1 && categoryId === 3) || (userId === 2 && categoryId === 4);
  }),
  canManageRegister: vi.fn(async (userId: number) => userId === 9),
}));
vi.mock("@/lib/db", () => ({ prisma: h.prisma }));

import { GET as groupGET } from "@/app/api/equipment/inventories/[id]/report/route";
import { GET as campaignGET } from "@/app/api/equipment/inventory-campaigns/[id]/report/route";

const groupCall = (id: string | number, query = "kind=soupis&format=pdf") => {
  const url = `http://x/api/equipment/inventories/${id}/report?${query}`;
  return groupGET({ nextUrl: new URL(url) } as never, { params: Promise.resolve({ id: String(id) }) });
};
const campaignCall = (id: string | number, query = "kind=soupis&format=xlsx") => {
  const url = `http://x/api/equipment/inventory-campaigns/${id}/report?${query}`;
  return campaignGET({ nextUrl: new URL(url) } as never, { params: Promise.resolve({ id: String(id) }) });
};

async function sheetRows(res: Response): Promise<{ rows: unknown[][]; sheet: XLSX.WorkSheet }> {
  const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer", cellNF: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return { rows: XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as unknown[][], sheet };
}

const SNAPSHOT = {
  assetTag: "100001",
  name: "Notebook ze snímku",
  serialNumber: null,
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
  // bez `note` — snímek schválený před jeho zavedením
};

beforeEach(() => {
  h.state.user = 1;
  for (const k of Object.keys(h.t)) delete h.t[k];
  h.t.users = [
    { id: 1, first_name: "Jan", last_name: "Zodpovědný" },
    { id: 9, first_name: "Eva", last_name: "Správcová" },
  ];
  h.t.categories = [
    { id: 3, name: "Kancelářská technika" },
    { id: 4, name: "Stroje" },
  ];
  h.t.rooms = [{ id: 7, name: "Kancelář A" }];
  h.t.items = [
    { id: 101, name: "Notebook dnes", asset_tag: "100001", serial_number: null, purchase_price: new Prisma.Decimal("9999.99"), quantity: 1 },
    { id: 102, name: "Židle", asset_tag: "100002", serial_number: null, purchase_price: null, quantity: 1 },
  ];
  h.t.campaigns = [
    { id: 5, name: "Inventarizace 2026", as_of_date: new Date("2026-12-31T00:00:00.000Z"), status: "active", manager_user_id: 9, started_at: new Date("2026-12-01T08:00:00.000Z"), closed_at: null, created_at: new Date("2026-11-30T08:00:00.000Z") },
  ];
  const inv = { method: "scan", created_at: new Date("2026-12-01T08:00:00.000Z"), submitted_at: null, submitted_by: null, approved_at: null, approved_by: null };
  h.t.inventories = [
    { ...inv, id: 50, campaign_id: 5, scope_id: 3, status: "in_progress", assigned_user_id: 1 },
    { ...inv, id: 51, campaign_id: 5, scope_id: 4, status: "approved", assigned_user_id: 9, submitted_at: new Date("2026-12-06T10:00:00.000Z"), submitted_by: 9, approved_at: new Date("2026-12-07T11:15:00.000Z"), approved_by: 9 },
    { ...inv, id: 70, campaign_id: null, scope_id: 3, status: "in_progress", assigned_user_id: null },
  ];
  const base = { found_method: null, scanned_at: null, scanned_by: null, counted_qty: null, explanation: null, proposed_action: null, notes: null, snapshot: null, found_room_id: null };
  h.t.lines = [
    { ...base, id: 1, inventory_id: 50, equipment_id: 101, expected_room_id: 7, expected_qty: 1, line_status: "found", found_room_id: 7, found_method: "scan", scanned_at: new Date("2026-12-05T09:30:00.000Z"), scanned_by: 1 },
    { ...base, id: 2, inventory_id: 50, equipment_id: 102, expected_room_id: 7, expected_qty: 1, line_status: "missing", explanation: "Rozbitá" },
    { ...base, id: 3, inventory_id: 51, equipment_id: 101, expected_room_id: 7, expected_qty: 1, line_status: "found", snapshot: { ...SNAPSHOT, categoryName: "Stroje" } },
  ];
});

describe("GET /api/equipment/inventories/[id]/report — přístup a vstup", () => {
  it("bez přihlášení → 401", async () => {
    h.state.user = null;
    const res = await groupCall(50);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Neautorizováno" });
  });

  it("bez přístupu k majetku → 403", async () => {
    h.state.user = 5;
    const res = await groupCall(50);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Nemáte oprávnění" });
  });

  it("cizí skupina → 403", async () => {
    h.state.user = 2;
    expect((await groupCall(50)).status).toBe(403);
  });

  it("neplatné ID, druh a formát → 400 s field", async () => {
    expect(await (await groupCall("abc")).json()).toMatchObject({ field: "id" });
    const kind = await groupCall(50, "kind=x&format=pdf");
    expect(kind.status).toBe(400);
    expect(await kind.json()).toMatchObject({ field: "kind" });
    expect(await (await groupCall(50, "kind=soupis&format=docx")).json()).toMatchObject({ field: "format" });
  });

  it("neexistující → 404; inventura bez inventarizace → 409", async () => {
    expect((await groupCall(999)).status).toBe(404);
    const res = await groupCall(70);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Soupis je jen pro inventury v rámci inventarizace." });
  });
});

describe("GET /api/equipment/inventories/[id]/report — dokument", () => {
  it("probíhající inventura → PDF náhled ke stažení s ASCII názvem", async () => {
    const res = await groupCall(50);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("X-Report-Preview")).toBe("1");
    expect(res.headers.get("Content-Disposition")).toContain(
      'attachment; filename="Inventurni-soupis-Inventarizace-2026-Kancelarska-technika-nahled.pdf"'
    );
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("náhled XLSX počítá snímek z aktuálních dat; čísla jsou číselné buňky, bez ceny „bez ocenění“", async () => {
    const res = await groupCall(50, "kind=soupis&format=xlsx");
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml");
    const { rows, sheet } = await sheetRows(res);
    expect(String(rows[0][0])).toContain("NÁHLED — neschváleno");
    const head = rows.findIndex((r) => r[0] === "Č.");
    expect(rows[head]).toContain("Poznámka / doklad");
    const notebook = rows.find((r) => r[1] === "100001")!;
    expect(notebook[2]).toBe("Notebook dnes");
    const priceCol = rows[head].indexOf("Cena za kus (Kč)");
    expect(notebook[priceCol]).toBe(9999.99);
    const priceCell = sheet[XLSX.utils.encode_cell({ r: rows.indexOf(notebook), c: priceCol })];
    expect(priceCell.t).toBe("n");
    expect(priceCell.z).toBe("#,##0.00");
    const chair = rows.find((r) => r[1] === "100002")!;
    expect(chair[priceCol]).toBe("bez ocenění");
    expect(chair).toContain("Chybí");
  });

  it("schválená inventura → bez náhledu, řádky jen ze snímku (starý snímek bez note)", async () => {
    h.state.user = 9;
    const res = await groupCall(51, "kind=soupis&format=xlsx");
    expect(res.headers.get("X-Report-Preview")).toBe("0");
    expect(res.headers.get("Content-Disposition")).toContain('filename="Inventurni-soupis-Inventarizace-2026-Stroje.xlsx"');
    const { rows } = await sheetRows(res);
    expect(String(rows[0][0])).not.toContain("NÁHLED");
    const notebook = rows.find((r) => r[1] === "100001")!;
    expect(notebook[2]).toBe("Notebook ze snímku");
    expect(notebook).toContain(1250.5);
    expect(rows.some((r) => String(r[0]).startsWith("Schválil: Eva Správcová 7. 12. 2026 12:15"))).toBe(true);
  });

  it("schválená inventura s řádkem bez platného snímku → náhled s vodoznakem a console.error jen s ID", async () => {
    h.state.user = 9;
    h.t.lines.push({
      id: 4, inventory_id: 51, equipment_id: 102, expected_room_id: 7, expected_qty: 1, line_status: "found",
      found_method: "scan", scanned_at: null, scanned_by: null, counted_qty: null, explanation: null, proposed_action: null,
      notes: null, found_room_id: 7, snapshot: { name: "Židle" },
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const res = await groupCall(51, "kind=soupis&format=xlsx");
      expect(res.headers.get("X-Report-Preview")).toBe("1");
      const { rows } = await sheetRows(res);
      expect(String(rows[0][0])).toContain("NÁHLED — neschváleno");
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(errorSpy.mock.calls[0]);
      expect(logged).toContain("51");
      expect(logged).toContain("4");
      expect(logged).not.toContain("Židle");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("souhrn uzavřené inventarizace s chybějícím snímkem → náhled", async () => {
    h.state.user = 9;
    h.t.campaigns[0].status = "closed";
    h.t.inventories = h.t.inventories.filter((i) => i.id !== 50);
    h.t.lines.find((l) => l.id === 3)!.snapshot = null;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const res = await campaignCall(5, "kind=soupis&format=xlsx");
      expect(res.headers.get("X-Report-Preview")).toBe("1");
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  // R28: odpovědná osoba = kdo inventuru odevzdal (převzal ji po změně zodpovědného), jinak přidělený při spuštění.
  it("odpovědná osoba v hlavičce = kdo odevzdal; bez odevzdání přidělený zodpovědný", async () => {
    const responsibleRow = (rows: unknown[][]) =>
      rows.find((r) => String(r[0]).startsWith("Osoba odpovědná za zjištění skutečného stavu:"))?.[0];

    const before = await sheetRows(await groupCall(50, "kind=soupis&format=xlsx"));
    expect(responsibleRow(before.rows)).toBe("Osoba odpovědná za zjištění skutečného stavu: Jan Zodpovědný");

    Object.assign(h.t.inventories.find((i) => i.id === 50)!, {
      status: "submitted",
      submitted_at: new Date("2026-12-06T10:00:00.000Z"),
      submitted_by: 9,
    });
    const after = await sheetRows(await groupCall(50, "kind=soupis&format=xlsx"));
    expect(responsibleRow(after.rows)).toBe("Osoba odpovědná za zjištění skutečného stavu: Eva Správcová");
    expect(after.rows.some((r) => String(r[0]).startsWith("Odevzdal: Eva Správcová"))).toBe(true);
  });

  it("protokol rozdílů obsahuje jen rozdíly a sloupec Vysvětlení", async () => {
    const res = await groupCall(50, "kind=rozdily&format=xlsx");
    expect(res.headers.get("Content-Disposition")).toContain("Protokol-rozdilu-");
    const { rows } = await sheetRows(res);
    const head = rows.findIndex((r) => r[0] === "Č.");
    expect(rows[head]).toContain("Vysvětlení");
    const data = rows.slice(head + 1).filter((r) => typeof r[0] === "number");
    expect(data.map((r) => r[1])).toEqual(["100002"]);
    expect(data[0]).toContain("Rozbitá");
  });
});

describe("GET /api/equipment/inventory-campaigns/[id]/report", () => {
  it("jen správa evidence (zodpovědný → 403)", async () => {
    expect((await campaignCall(5)).status).toBe(403);
  });

  it("souhrn: řádky všech skupin se Skupinou a Zodpovědným; neuzavřená inventarizace = náhled", async () => {
    h.state.user = 9;
    const res = await campaignCall(5);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Report-Preview")).toBe("1");
    expect(res.headers.get("Content-Disposition")).toContain('filename="Inventurni-soupis-Inventarizace-2026-nahled.xlsx"');
    const { rows } = await sheetRows(res);
    expect(rows.some((r) => r[0] === "Skupina: Všechny skupiny")).toBe(true);
    expect(rows.some((r) => r[0] === "Osoba odpovědná za zjištění skutečného stavu: podle skupin")).toBe(true);
    const head = rows.findIndex((r) => r[0] === "Č.");
    expect(rows[head].slice(0, 6)).toEqual(["Č.", "Inv. číslo", "Název", "Výrobní číslo", "Skupina", "Zodpovědný"]);
    const data = rows.slice(head + 1).filter((r) => typeof r[0] === "number");
    expect(data.map((r) => [r[2], r[4], r[5]])).toEqual([
      ["Notebook dnes", "Kancelářská technika", "Jan Zodpovědný"],
      ["Židle", "Kancelářská technika", "Jan Zodpovědný"],
      ["Notebook ze snímku", "Stroje", "Eva Správcová"],
    ]);
  });

  it("uzavřená inventarizace se všemi schválenými → finální PDF", async () => {
    h.state.user = 9;
    h.t.campaigns[0].status = "closed";
    h.t.inventories = h.t.inventories.filter((i) => i.id !== 50);
    const res = await campaignCall(5, "kind=rozdily&format=pdf");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Report-Preview")).toBe("0");
    expect(res.headers.get("Content-Disposition")).toContain('filename="Protokol-rozdilu-Inventarizace-2026.pdf"');
  });

  it("neexistující → 404", async () => {
    h.state.user = 9;
    expect((await campaignCall(999)).status).toBe(404);
  });
});
