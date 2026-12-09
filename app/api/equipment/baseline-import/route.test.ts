import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BaselineDbContext, BaselineDbItem } from "@/lib/equipment/baseline-import/types";

/**
 * Route převzetí stavu: skutečný parser, plánovač i zápis po dávkách; mockované jsou jen
 * přihlášení, oprávnění, snímek DB (`loadBaselineContext`) a `tx`. Vymyšlená data.
 */

const ADMIN = 1;
const OTHER = 2;

const h = vi.hoisted(() => {
  const state = {
    currentUser: 1,
    inventoriesInProgress: 0,
    activeCampaigns: 0,
    items: [] as Record<string, unknown>[],
  };
  const updateMany = vi.fn(async (args: { where: { id: number }; data: Record<string, unknown> }) => {
    const it = state.items.find((i) => i.id === args.where.id);
    if (!it) return { count: 0 };
    for (const [k, v] of Object.entries(args.data)) if (k !== "updated_at") it[k] = v;
    return { count: 1 };
  });
  const tx = { equipment_items: { updateMany } };
  const audit = vi.fn(async () => undefined);
  return { state, tx, updateMany, audit };
});
const { state, updateMany, audit } = h;

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { id: String(h.state.currentUser) } })) }));
vi.mock("@/lib/equipment/access", () => ({
  canAdministerEquipment: vi.fn(async (userId: number) => userId === 1),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_inventories: { count: vi.fn(async () => h.state.inventoriesInProgress) },
    equipment_inventory_campaigns: { count: vi.fn(async () => h.state.activeCampaigns) },
    $transaction: vi.fn(async (fn: (t: typeof h.tx) => Promise<unknown>) => fn(h.tx)),
  },
}));
vi.mock("@/lib/equipment/audit", () => ({ logEquipmentAudit: h.audit }));
vi.mock("@/lib/equipment/baseline-import/load", () => ({
  loadBaselineContext: vi.fn(
    async (): Promise<BaselineDbContext> => ({
      items: h.state.items.map((i) => ({ ...i }) as BaselineDbItem),
      rooms: [{ id: 1, code: "9001", name: "Testovací sklad", is_active: true }],
      categories: [{ id: 7, name: "Nábytek" }],
      series: { start: 140000, lastIssued: null },
    })
  ),
}));

import { POST } from "@/app/api/equipment/baseline-import/route";

const HEADERS = ["Akce", "Zdroj", "Inv. číslo", "Ks", "Pořizovací cena (Kč/ks bez DPH)", "Středisko", "Účet"];

function workbook(rows: unknown[][]): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Převzetí");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Řádky 2–5 v Excelu: provede se / konflikt / beze změny / provede se s rozporem (částečně). */
const PACKAGE = () =>
  workbook([
    HEADERS,
    ["doplnit", "t:11", "900011", 1, "100.00", "1010", ""],
    ["doplnit", "t:12", "900012", 1, "100.00", "", ""],
    ["doplnit", "t:13", "900013", 1, "", "1010", ""],
    ["doplnit", "t:14", "900014", 1, "100.00", "", "501700"],
  ]);

function dbItem(id: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    asset_tag: String(900000 + id),
    name: `Položka ${id}`,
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
    hasOpenAssignment: false,
    ...extra,
  };
}

function call(fields: { mode?: string; file?: Buffer | null; fileName?: string; rows?: string }) {
  const fd = new FormData();
  if (fields.mode !== undefined) fd.set("mode", fields.mode);
  if (fields.file !== null) {
    fd.set("file", new File([new Uint8Array(fields.file ?? PACKAGE())], fields.fileName ?? "balicek-test.xlsx"));
  }
  if (fields.rows !== undefined) fd.set("rows", fields.rows);
  return POST(new Request("http://x/api/equipment/baseline-import", { method: "POST", body: fd }) as never);
}

beforeEach(() => {
  state.currentUser = ADMIN;
  state.inventoriesInProgress = 0;
  state.activeCampaigns = 0;
  state.items = [
    dbItem(11),
    dbItem(12, { purchase_price: "500.00" }),
    dbItem(13, { cost_center: "1010" }),
    dbItem(14, { purchase_price: "500.00" }),
  ];
  updateMany.mockClear();
  audit.mockClear();
});

describe("POST /api/equipment/baseline-import", () => {
  it("bez správy Majetku 403 a nic se nečte ani nezapisuje", async () => {
    state.currentUser = OTHER;
    const preview = await call({ mode: "preview" });
    expect(preview.status).toBe(403);
    await expect(preview.json()).resolves.toEqual({ error: "Nemáte oprávnění" });
    expect((await call({ mode: "apply", rows: "[2]" })).status).toBe(403);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("během aktivní inventarizace i probíhající inventury provedení 409 a nic se nezapíše", async () => {
    state.activeCampaigns = 1;
    const res = await call({ mode: "apply", rows: "[2]" });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: "Probíhá inventura nebo inventarizace — převzetí stavu počká na její dokončení.",
    });
    state.activeCampaigns = 0;
    state.inventoriesInProgress = 1;
    expect((await call({ mode: "apply", rows: "[2]" })).status).toBe(409);
    expect(updateMany).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("náhled během inventarizace projde a hlásí blokaci", async () => {
    state.activeCampaigns = 1;
    const res = await call({ mode: "preview" });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ inventoryInProgress: true });
  });

  it("neplatný výběr řádků 400 s field rows", async () => {
    for (const rows of ['"x"', "x", "[]", "[2,2]", "[0]", "[1.5]", '["2"]', "{}"]) {
      const res = await call({ mode: "apply", rows });
      expect(res.status, rows).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ field: "rows" });
    }
    const missing = await call({ mode: "apply" });
    await expect(missing.json()).resolves.toMatchObject({ field: "rows" });
    const tooMany = await call({ mode: "apply", rows: JSON.stringify(Array.from({ length: 20001 }, (_, i) => i + 1)) });
    expect(tooMany.status).toBe(400);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("neplatný režim nebo soubor 400 s field", async () => {
    await expect((await call({ mode: "nic" })).json()).resolves.toMatchObject({ field: "mode" });
    await expect((await call({ mode: "preview", file: null })).json()).resolves.toMatchObject({ field: "file" });
    const xls = await call({ mode: "preview", fileName: "balicek.xls" });
    expect(xls.status).toBe(400);
    await expect(xls.json()).resolves.toMatchObject({ field: "file" });
  });

  it("chyba celého souboru (chybí hlavička) → 400 s českým textem parseru a field file", async () => {
    const res = await call({ mode: "preview", file: workbook([["Něco", "Jiného"], ["a", "b"]]) });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: "V listu chybí hlavička balíčku (sloupce „Akce“, „Zdroj“ a „Inv. číslo“).",
      field: "file",
    });
  });

  it("náhled vrátí counts a totals; řádky jen provede se / konflikt / k rozhodnutí", async () => {
    const res = await call({ mode: "preview" });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.fileName).toBe("balicek-test.xlsx");
    expect(data.counts.doplnit).toEqual({ apply: 2, unchanged: 1, conflict: 1, decide: 0 });
    expect(data.totals).toEqual(
      expect.objectContaining({ referenceCount: expect.any(Number), referenceValue: expect.any(String) })
    );
    expect(data.rows.map((r: { rowNumber: number; state: string }) => [r.rowNumber, r.state])).toEqual([
      [2, "apply"],
      [3, "conflict"],
      [5, "apply"],
    ]);
    expect(data.errors).toEqual([]);
    expect(data.inventoryInProgress).toBe(false);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("provedení přepočítá plán ze souboru: konflikt, beze změny i řádek mimo soubor se neprovedou; vrací partial a totals", async () => {
    const res = await call({ mode: "apply", rows: "[2,3,4,5,99]" });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.applied).toBe(2);
    expect(data.failedBatch).toBeNull();
    expect(data.skipped).toEqual([
      { rowNumber: 3, reason: expect.stringMatching(/cen/i) },
      { rowNumber: 4, reason: "Beze změny — už provedeno" },
      { rowNumber: 99, reason: "Řádek v souboru není nebo má chybu" },
    ]);
    expect(data.partial).toEqual([{ rowNumber: 5, reason: expect.stringMatching(/^Částečně provedeno — /) }]);
    expect(data.totals).toEqual(expect.objectContaining({ afterCount: expect.any(Number) }));

    // Zapsalo se jen u řádků 2 a 5 (položky 11 a 14); konflikt 12 ani 13 beze změny se nedotkly.
    expect(updateMany.mock.calls.map(([a]) => a.where.id).sort()).toEqual([11, 14]);
    expect(state.items.find((i) => i.id === 12)?.purchase_price).toBe("500.00");
    expect(state.items.find((i) => i.id === 14)?.purchase_price).toBe("500.00");
    expect(state.items.find((i) => i.id === 14)?.gl_account).toBe("501700");
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "item_baseline_import" }), h.tx);
  });

  it("součty po provedení = skutečný stav: nevybraný řádek Provede se se do nich nepočítá", async () => {
    // Náhled simuluje řádek 5 (doplní účet 501700 → položka 14 je drobný majetek za 500 Kč).
    const preview = await (await call({ mode: "preview" })).json();
    expect(preview.totals).toMatchObject({ afterCount: 1, afterValue: "500.00" });

    const res = await call({ mode: "apply", rows: "[2]" });
    const data = await res.json();
    expect(data.applied).toBe(1);
    expect(state.items.find((i) => i.id === 14)?.gl_account).toBeNull();
    expect(data.totals).toMatchObject({ afterCount: 0, afterValue: "0.00" });
  });

  it("řádek, který v souboru není ve stavu provede se, se neprovede ani když je jediný ve výběru", async () => {
    const res = await call({ mode: "apply", rows: "[3]" });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ applied: 0, partial: [], failedBatch: null });
    expect(data.skipped).toHaveLength(1);
    expect(data.skipped[0].rowNumber).toBe(3);
    expect(updateMany).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
});
