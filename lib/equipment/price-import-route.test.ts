import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

type ItemRow = {
  id: number;
  name: string;
  asset_tag: string | null;
  purchase_price: { toFixed: (n: number) => string } | null;
  purchase_date: Date | null;
};

const h = vi.hoisted(() => {
  const state = { currentUser: 1, items: [] as ItemRow[] };
  const dec = (s: string) => ({ toFixed: (n: number) => Number(s).toFixed(n) });
  const itemsUpdateMany = vi.fn(
    async (args: {
      where: { id: number; purchase_price: string | null; purchase_date: Date | null };
      data: { purchase_price: string; purchase_date: Date | null };
    }) => {
      const row = state.items.find((i) => i.id === args.where.id);
      if (!row) return { count: 0 };
      const price = row.purchase_price ? row.purchase_price.toFixed(2) : null;
      const wantPrice = args.where.purchase_price == null ? null : Number(args.where.purchase_price).toFixed(2);
      const date = row.purchase_date?.toISOString() ?? null;
      const wantDate = args.where.purchase_date?.toISOString() ?? null;
      if (price !== wantPrice || date !== wantDate) return { count: 0 };
      row.purchase_price = dec(args.data.purchase_price);
      row.purchase_date = args.data.purchase_date;
      return { count: 1 };
    }
  );
  const tx = {
    equipment_items: {
      findMany: vi.fn(async () => state.items),
      updateMany: itemsUpdateMany,
    },
  };
  const audit = vi.fn<(params: unknown, db?: unknown) => Promise<void>>(async () => undefined);
  return { state, tx, itemsUpdateMany, audit, dec };
});
const { state, tx, itemsUpdateMany, audit, dec } = h;

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (h.state.currentUser ? { user: { id: String(h.state.currentUser) } } : null)),
}));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async (userId: number) => userId === 1),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    ...h.tx,
    $transaction: vi.fn(async (fn: (t: typeof h.tx) => Promise<unknown>) => fn(h.tx)),
  },
}));
vi.mock("@/lib/equipment/audit", () => ({ logEquipmentAudit: (p: unknown, db?: unknown) => h.audit(p, db) }));

import { POST } from "@/app/api/equipment/price-import/route";

/** Syntetický export (žádná skutečná data). */
function xlsx(rows: unknown[][]): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "List1");
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
}

const EXPORT = xlsx([
  ["Inventární číslo", "Název", "Pořizovací cena", "Datum pořízení"],
  ["100001", "Stůl", "1 250,50", "5. 3. 2021"], // nová cena
  ["100002", "Židle", "900", ""], // konflikt (má 800)
  ["100003", "Stroj", "120 000", ""], // nad 80 000
  ["100004", "Lampa", "300", ""], // beze změny
  ["999999", "Neznámé", "10", ""], // nespárováno
  ["100005", "Skříň", "x", ""], // chyba řádku
  ["100006", "Police", "50", ""],
  ["100006", "Police", "60", ""], // duplicita
]);

function form(fields: Record<string, string>, file: Uint8Array | null = EXPORT, fileName = "gen.xlsx"): FormData {
  const fd = new FormData();
  if (file) fd.append("file", new File([file as BlobPart], fileName));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

const call = (fd: FormData) =>
  POST(new Request("http://x/api/equipment/price-import", { method: "POST", body: fd }) as never);

const item = (id: number, tag: string, price: string | null, date: string | null = null): ItemRow => ({
  id,
  name: `Položka ${id}`,
  asset_tag: tag,
  purchase_price: price == null ? null : dec(price),
  purchase_date: date ? new Date(`${date}T00:00:00.000Z`) : null,
});

beforeEach(() => {
  vi.clearAllMocks();
  state.currentUser = 1;
  state.items = [
    item(1, "100001", null),
    item(2, "100002", "800.00"),
    item(3, "100003", null),
    item(4, "100004", "300.00"),
    item(5, "100005", null),
    item(6, "100006", null),
  ];
});

describe("POST /api/equipment/price-import", () => {
  it("401 bez přihlášení, 403 bez správy modulu", async () => {
    state.currentUser = 0;
    let res = await call(form({ mode: "preview" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Neautorizováno" });
    state.currentUser = 2;
    res = await call(form({ mode: "preview" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Nemáte oprávnění" });
  });

  it("neplatný režim, chybějící nebo špatný soubor → 400 s polem", async () => {
    let res = await call(form({ mode: "smazat" }));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("mode");
    res = await call(form({ mode: "preview" }, null));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("file");
    res = await call(form({ mode: "preview" }, EXPORT, "gen.csv"));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("file");
    res = await call(form({ mode: "preview" }, new TextEncoder().encode("Název;Cena\nStůl;1"), "gen.xlsx"));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("file");
  });

  it("náhled rozdělí řádky do skupin a nic nezapíše", async () => {
    const res = await call(form({ mode: "preview" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.matched.map((m: { itemId: number }) => m.itemId)).toEqual([1, 2, 3]);
    expect(body.matched.find((m: { itemId: number }) => m.itemId === 2)).toMatchObject({
      conflict: true,
      oldPrice: "800.00",
      newPrice: "900.00",
      itemName: "Položka 2",
    });
    expect(body.matched.find((m: { itemId: number }) => m.itemId === 3).overThreshold).toBe(true);
    expect(body.unmatched).toEqual(["999999"]);
    expect(body.duplicates).toEqual(["100006"]);
    expect(body.errors).toEqual([expect.objectContaining({ rowNumber: 7 })]);
    expect(body.unchangedCount).toBe(1);
    expect(body.columns.price).toBe("Pořizovací cena");
    expect(itemsUpdateMany).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  /** Výběr z náhledu: ID + staré hodnoty, jak je správce viděl (jen podmínka, ne data). */
  const sel = (...entries: [number, string | null, string | null][]) =>
    JSON.stringify(entries.map(([itemId, oldPrice, oldDate]) => ({ itemId, oldPrice, oldDate })));

  it("provedení: zapíše jen vybrané z plánu, konflikt bez přepisu přeskočí, cizí ID ohlásí", async () => {
    const res = await call(
      form({
        mode: "apply",
        items: sel([1, null, null], [2, "800.00", null], [4, "300.00", null], [77, null, null]),
        overwrite: "false",
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.applied).toBe(1);
    expect(body.skipped).toEqual({ notInPlan: [4, 77], conflict: [2], changed: [] });
    expect(state.items[0].purchase_price?.toFixed(2)).toBe("1250.50");
    expect(state.items[0].purchase_date?.toISOString().slice(0, 10)).toBe("2021-03-05");
    expect(state.items[1].purchase_price?.toFixed(2)).toBe("800.00");
    expect(audit).toHaveBeenCalledTimes(1);
    const [params, db] = audit.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(db).toBe(tx);
    expect(params).toMatchObject({
      userId: 1,
      action: "item_price_import",
      tableName: "equipment_items",
      detail: {
        fileName: "gen.xlsx",
        count: 1,
        items: [{ itemId: 1, assetTag: "100001", purchase_price: "1250.50", purchase_date: "2021-03-05" }],
      },
      oldValues: { items: [{ itemId: 1, purchase_price: null, purchase_date: null }] },
    });
  });

  it("provedení s přepisem zapíše i konflikt; cena ze serveru, ne od klienta", async () => {
    const res = await call(
      form({ mode: "apply", items: sel([2, "800.00", null], [3, null, null]), overwrite: "true", price: "1" })
    );
    const body = await res.json();
    expect(body.applied).toBe(2);
    expect(state.items[1].purchase_price?.toFixed(2)).toBe("900.00");
    expect(state.items[2].purchase_price?.toFixed(2)).toBe("120000.00");
    const [params] = audit.mock.calls[0] as [Record<string, { items: unknown[] }>];
    expect(params.oldValues.items).toEqual([
      { itemId: 2, purchase_price: "800.00", purchase_date: null },
      { itemId: 3, purchase_price: null, purchase_date: null },
    ]);
  });

  it("položka bez ceny v náhledu, která mezitím cenu dostala, se nepřepíše ani s přepisem", async () => {
    // Náhled: položka 1 bez ceny (Spárováno). Před provedením jí někdo zapsal cenu → teď by byla konflikt.
    state.items[0].purchase_price = dec("700.00");
    const res = await call(form({ mode: "apply", items: sel([1, null, null], [3, null, null]), overwrite: "true" }));
    const body = await res.json();
    expect(body.applied).toBe(1);
    expect(body.skipped).toEqual({ notInPlan: [], conflict: [], changed: [1] });
    expect(state.items[0].purchase_price?.toFixed(2)).toBe("700.00");
    const [params] = audit.mock.calls[0] as [{ detail: { items: { itemId: number }[] } }];
    expect(params.detail.items.map((i) => i.itemId)).toEqual([3]);
  });

  it("změna jen data jiným uživatelem od náhledu → changed, nic se nezapíše", async () => {
    // Náhled: konflikt položky 2 (800 Kč, bez data). Mezitím jí někdo doplnil datum.
    state.items[1].purchase_date = new Date("2020-02-02T00:00:00.000Z");
    const res = await call(form({ mode: "apply", items: sel([2, "800.00", null]), overwrite: "true" }));
    const body = await res.json();
    expect(body.applied).toBe(0);
    expect(body.skipped).toEqual({ notInPlan: [], conflict: [], changed: [2] });
    expect(state.items[1].purchase_price?.toFixed(2)).toBe("800.00");
    expect(itemsUpdateMany).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("položka změněná až při zápisu (podmíněný update) se přeskočí jako changed", async () => {
    itemsUpdateMany.mockResolvedValueOnce({ count: 0 });
    const res = await call(form({ mode: "apply", items: sel([1, null, null]) }));
    const body = await res.json();
    expect(body.applied).toBe(0);
    expect(body.skipped.changed).toEqual([1]);
    expect(audit).not.toHaveBeenCalled();
  });

  it("neplatný výběr → 400 s polem items; neplatný přepis → 400 overwrite", async () => {
    const bad = [
      "nejson",
      "[]",
      "[1]",
      JSON.stringify({ a: 1 }),
      sel([1, null, null], [1, null, null]),
      sel([0, null, null]),
      JSON.stringify([{ itemId: 1.5, oldPrice: null, oldDate: null }]),
      JSON.stringify([{ itemId: 1, oldDate: null }]),
      sel([1, "1250,50", null]),
      sel([1, "-1.00", null]),
      sel([1, null, "5. 3. 2021"]),
    ];
    for (const value of bad) {
      const res = await call(form({ mode: "apply", items: value }));
      expect(res.status).toBe(400);
      expect((await res.json()).field).toBe("items");
    }
    const res = await call(form({ mode: "apply", items: sel([1, null, null]), overwrite: "ano" }));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("overwrite");
  });

  it("velký import rozdělí souhrnný audit na části", async () => {
    const n = 1200;
    const rows: unknown[][] = [["Inventární číslo", "Pořizovací cena"]];
    state.items = [];
    for (let i = 1; i <= n; i++) {
      rows.push([String(200000 + i), "10"]);
      state.items.push(item(i, String(200000 + i), null));
    }
    const items = sel(...state.items.map((i): [number, null, null] => [i.id, null, null]));
    const res = await call(form({ mode: "apply", items }, xlsx(rows)));
    expect((await res.json()).applied).toBe(n);
    expect(audit).toHaveBeenCalledTimes(3);
    const parts = audit.mock.calls.map((c) => (c[0] as { detail: { part: number; parts: number; items: unknown[] } }).detail);
    expect(parts.map((p) => [p.part, p.parts, p.items.length])).toEqual([
      [1, 3, 500],
      [2, 3, 500],
      [3, 3, 200],
    ]);
  });
});
