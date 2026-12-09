/**
 * Převzetí stavu majetku — plán řádků balíčku proti snímku DB (čistá funkce, bez DB).
 * Stejný plán počítá náhled i zápis (ten ho přepočítá uvnitř transakce), takže opakované
 * nahrání téhož balíčku vrátí hotové řádky jako „beze změny“.
 */

import { manualTagSeriesConflict } from "@/lib/equipment/asset-number";
import { normalizeCategoryName } from "@/lib/equipment/excel-import";
import { normalizeAssetTagKey } from "@/lib/equipment/price-import";
import { EQUIPMENT_ITEM_STATUS, isEquipmentAssignedStatus } from "@/lib/equipment-status";
import { computeBaselineTotals, formatCents, priceCents, type BaselineTotalsOptions } from "./totals";
import {
  BASELINE_ACTIONS,
  type BaselineAction,
  type BaselineDbContext,
  type BaselineDbItem,
  type BaselinePlan,
  type BaselinePlanRow,
  type BaselineRow,
  type BaselineRowState,
} from "./types";

/** Značka položky založené importem = první řádek `origin_note`. */
export function baselineImportMarker(source: string): string {
  return `[import:${source}]`;
}

/** `origin_note` založené položky: značka a pod ní text původu ze sloupce `Poznámka`. */
export function baselineOriginNote(source: string, note: string | null): string {
  return note ? `${baselineImportMarker(source)}\n${note}` : baselineImportMarker(source);
}

const NOT_IN_SERIES_TEXT = "Číselná řada inventárních čísel není nastavená";
const DISPOSED_TEXT = "Položka je vyřazená";

type Changes = BaselinePlanRow["changes"];
type Outcome = {
  state: BaselineRowState;
  itemId?: number | null;
  changes?: Changes;
  conflicts?: string[];
  roomId?: number | null;
  moveKind?: "place" | "move" | null;
  categoryId?: number | null;
};

type Room = BaselineDbContext["rooms"][number];

const roomKey = (code: string) => code.trim().toUpperCase();
const isDisposed = (it: BaselineDbItem) => it.status === EQUIPMENT_ITEM_STATUS.VYRAZENO;
const isEmpty = (v: string | null | undefined) => v == null || v.trim() === "";

function formatCzk(value: string): string {
  const cents = priceCents(value);
  if (cents == null) return value;
  const [whole, frac] = formatCents(cents).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${frac} Kč`;
}

function formatDate(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}` : value;
}

type FieldKind = "price" | "date" | "text";
const sameValue = (kind: FieldKind, a: string, b: string) =>
  kind === "price" ? priceCents(a) === priceCents(b) : kind === "date" ? a.slice(0, 10) === b.slice(0, 10) : a.trim() === b.trim();
const display = (kind: FieldKind, v: string) => (kind === "price" ? formatCzk(v) : kind === "date" ? formatDate(v) : v.trim());

class PlanIndex {
  private byTag = new Map<string, BaselineDbItem | null>();
  private byMarker = new Map<string, BaselineDbItem>();
  private activeRooms = new Map<string, Room>();
  private roomsById = new Map<number, Room>();
  private categories = new Map<string, number>();
  readonly maxSeriesTagInDb: number | null;

  constructor(readonly ctx: BaselineDbContext) {
    let max: number | null = null;
    for (const it of ctx.items) {
      if (it.asset_tag) {
        const key = normalizeAssetTagKey(it.asset_tag);
        if (key) this.byTag.set(key, this.byTag.has(key) ? null : it);
        if (/^1\d{5}$/.test(key)) max = Math.max(max ?? 0, Number(key));
      }
      const firstLine = it.origin_note?.split(/\r?\n/, 1)[0]?.trim() ?? "";
      const marker = firstLine.match(/^\[import:(.+)\]$/);
      if (marker && !this.byMarker.has(marker[1])) this.byMarker.set(marker[1], it);
    }
    const fromDb = ctx.maxSeriesTagInDb ?? null;
    this.maxSeriesTagInDb = fromDb == null ? max : Math.max(max ?? 0, fromDb);
    for (const r of ctx.rooms) {
      this.roomsById.set(r.id, r);
      if (r.is_active) this.activeRooms.set(roomKey(r.code), r);
    }
    for (const c of ctx.categories) {
      const key = normalizeCategoryName(c.name);
      if (!this.categories.has(key)) this.categories.set(key, c.id);
    }
  }

  /** Položka podle inventárního čísla: undefined = není, null = víc položek. */
  itemByTag(tag: string): BaselineDbItem | null | undefined {
    return this.byTag.get(normalizeAssetTagKey(tag));
  }
  hasTag(tag: string): boolean {
    return this.byTag.has(normalizeAssetTagKey(tag));
  }
  itemByMarker(source: string): BaselineDbItem | undefined {
    return this.byMarker.get(source);
  }
  activeRoom(code: string): Room | undefined {
    return this.activeRooms.get(roomKey(code));
  }
  roomLabel(id: number): string {
    const r = this.roomsById.get(id);
    return r ? `${r.code} – ${r.name}` : `č. ${id}`;
  }
  categoryId(name: string): number | undefined {
    return this.categories.get(normalizeCategoryName(name));
  }
}

/** Existující položka řádku, nebo konflikt (není / číslo odpovídá víc položkám). */
function resolveItem(row: BaselineRow, idx: PlanIndex): { item: BaselineDbItem } | { conflict: string } {
  const tag = row.assetTag ?? "";
  const found = row.assetTag ? idx.itemByTag(row.assetTag) : undefined;
  if (found === null) return { conflict: `Inventární číslo ${tag} odpovídá více položkám` };
  if (!found) return { conflict: `Položka s inventárním číslem ${tag} v aplikaci není` };
  return { item: found };
}

function planFill(row: BaselineRow, item: BaselineDbItem): Outcome {
  const fields: [keyof BaselineDbItem & string, string, string | null, string | null, FieldKind][] = [
    ["purchase_price", "Pořizovací cena", row.unitPrice, item.purchase_price, "price"],
    ["purchase_date", "Datum pořízení", row.purchaseDate, item.purchase_date, "date"],
    ["in_service_date", "Datum zařazení", row.inServiceDate, item.in_service_date, "date"],
    ["cost_center", "Středisko", row.costCenter, item.cost_center, "text"],
    ["gl_account", "Účet", row.glAccount, item.gl_account, "text"],
    ["origin_note", "Poznámka", row.note, item.origin_note, "text"],
  ];
  const changes: Changes = {};
  const conflicts: string[] = [];
  for (const [field, label, pkg, db, kind] of fields) {
    if (isEmpty(pkg)) continue;
    // `from` = přesná hodnota v DB (i "" nebo jen mezery) — zápis je na ni podmíněný.
    if (isEmpty(db)) changes[field] = { from: db ?? null, to: pkg };
    else if (!sameValue(kind, db!, pkg!)) conflicts.push(`${label}: v aplikaci ${display(kind, db!)}, v balíčku ${display(kind, pkg!)}`);
  }
  const hasChanges = Object.keys(changes).length > 0;
  // Vyřazená položka se nemění; když je už vše doplněné, řádek je hotový (opakované nahrání).
  if (isDisposed(item) && hasChanges) return { state: "conflict", conflicts: [DISPOSED_TEXT, ...conflicts] };
  if (hasChanges) return { state: "apply", changes, conflicts };
  return { state: conflicts.length ? "conflict" : "unchanged", conflicts };
}

function planRoom(row: BaselineRow, item: BaselineDbItem, idx: PlanIndex): Outcome {
  const room = row.roomCode ? idx.activeRoom(row.roomCode) : undefined;
  if (!room) return { state: "conflict", conflicts: [`Místnost s kódem ${row.roomCode ?? ""} v aplikaci není`] };
  if (item.room_id === room.id) return { state: "unchanged", roomId: room.id };
  if (isDisposed(item)) return { state: "conflict", roomId: room.id, conflicts: [DISPOSED_TEXT] };
  const changes = { room_id: { from: item.room_id, to: room.id } };
  if (item.room_id == null) return { state: "apply", roomId: room.id, moveKind: "place", changes };
  if (row.action === "presunout") return { state: "apply", roomId: room.id, moveKind: "move", changes };
  return { state: "conflict", roomId: room.id, conflicts: [`Položka už je v místnosti ${idx.roomLabel(item.room_id)}`] };
}

function planQuantity(row: BaselineRow, item: BaselineDbItem): Outcome {
  if (row.quantity == null || row.oldQuantity == null) return { state: "conflict", conflicts: ["Chybí Ks nebo Původní ks"] };
  if (item.quantity === row.quantity) return { state: "unchanged" };
  if (isDisposed(item)) return { state: "conflict", conflicts: [DISPOSED_TEXT] };
  if (item.quantity === row.oldQuantity) {
    return { state: "apply", changes: { quantity: { from: item.quantity, to: row.quantity } } };
  }
  return {
    state: "conflict",
    conflicts: [`Počet kusů: v aplikaci ${item.quantity}, v balíčku původně ${row.oldQuantity} (nově ${row.quantity})`],
  };
}

function planDispose(row: BaselineRow, item: BaselineDbItem): Outcome {
  if (isDisposed(item)) return { state: "unchanged" };
  const conflicts: string[] = [];
  if (item.hasOpenAssignment || isEquipmentAssignedStatus(item.status)) conflicts.push("Položka je přiřazená držiteli");
  else if (item.status === EQUIPMENT_ITEM_STATUS.SERVIS) conflicts.push("Položka je v servisu");
  if (row.quantity != null && row.quantity !== item.quantity) {
    conflicts.push(`Počet kusů: v aplikaci ${item.quantity}, v balíčku ${row.quantity} — částečné vyřazení se nedělá`);
  }
  if (!row.date) conflicts.push("Chybí datum vyřazení");
  // Důvod a doklad se doplňují jen do prázdného; jiná neprázdná hodnota = konflikt.
  const fills: Changes = {};
  const fields: [string, string, string | null, string | null | undefined][] = [
    ["disposal_reason", "Důvod vyřazení", row.reason, item.disposal_reason],
    ["disposal_document", "Doklad k vyřazení", row.document, item.disposal_document],
  ];
  for (const [field, label, pkg, db] of fields) {
    if (isEmpty(pkg)) continue;
    if (isEmpty(db)) fills[field] = { from: db ?? null, to: pkg };
    else if (db!.trim() !== pkg!.trim()) conflicts.push(`${label}: v aplikaci ${db!.trim()}, v balíčku ${pkg!.trim()}`);
  }
  if (conflicts.length) return { state: "conflict", conflicts };
  const changes: Changes = {
    status: { from: item.status, to: EQUIPMENT_ITEM_STATUS.VYRAZENO },
    disposed_at: { from: item.disposed_at, to: row.date },
    ...fills,
  };
  return { state: "apply", changes };
}

function planCreate(row: BaselineRow, idx: PlanIndex, claimedTags: Set<string>): Outcome {
  const existing = idx.itemByMarker(row.source);
  if (existing) return { state: "unchanged", itemId: existing.id };

  const conflicts: string[] = [];
  if (row.assetTag) {
    const key = normalizeAssetTagKey(row.assetTag);
    if (idx.hasTag(row.assetTag)) conflicts.push("Inventární číslo už existuje");
    else if (claimedTags.has(key)) conflicts.push("Inventární číslo je v balíčku víckrát");
    else {
      const seriesConflict = manualTagSeriesConflict(key, { series: idx.ctx.series, maxInDb: idx.maxSeriesTagInDb });
      if (seriesConflict) conflicts.push(seriesConflict);
    }
    claimedTags.add(key);
  } else if (idx.ctx.series === null) {
    conflicts.push(NOT_IN_SERIES_TEXT);
  }

  const categoryId = row.category ? idx.categoryId(row.category) : undefined;
  if (!row.category) conflicts.push("Chybí skupina");
  else if (categoryId === undefined) conflicts.push(`Skupina ${row.category} v aplikaci není`);

  const room = row.roomCode ? idx.activeRoom(row.roomCode) : undefined;
  if (row.roomCode && !room) conflicts.push(`Místnost s kódem ${row.roomCode} v aplikaci není`);
  if (!row.name) conflicts.push("Chybí název");

  const ids = { categoryId: categoryId ?? null, roomId: room?.id ?? null };
  if (conflicts.length) return { state: "conflict", conflicts, ...ids };

  const changes: Changes = {};
  const set = (field: string, to: string | number | null) => {
    if (to != null) changes[field] = { from: null, to };
  };
  set("asset_tag", row.assetTag);
  set("name", row.name);
  set("category_id", ids.categoryId);
  set("quantity", row.quantity ?? 1);
  set("purchase_price", row.unitPrice);
  set("purchase_date", row.purchaseDate);
  set("in_service_date", row.inServiceDate);
  set("cost_center", row.costCenter);
  set("gl_account", row.glAccount);
  set("room_id", ids.roomId);
  set("invoice_number", row.document);
  set("supplier", row.supplier);
  set("origin_note", baselineOriginNote(row.source, row.note));
  set("status", EQUIPMENT_ITEM_STATUS.SKLADEM);
  return { state: "apply", changes, ...ids };
}

function planRow(row: BaselineRow, idx: PlanIndex, claimedTags: Set<string>): Outcome {
  if (row.action === "zalozit") return planCreate(row, idx, claimedTags);
  if (row.action === "rozhodnout") {
    const found = row.assetTag ? idx.itemByTag(row.assetTag) : undefined;
    return { state: "decide", itemId: found?.id ?? null };
  }
  const resolved = resolveItem(row, idx);
  if ("conflict" in resolved) return { state: "conflict", conflicts: [resolved.conflict] };
  const { item } = resolved;
  const outcome =
    row.action === "doplnit"
      ? planFill(row, item)
      : row.action === "umistit" || row.action === "presunout"
        ? planRoom(row, item, idx)
        : row.action === "kusy"
          ? planQuantity(row, item)
          : planDispose(row, item);
  return { ...outcome, itemId: item.id };
}

function emptyCounts(): BaselinePlan["counts"] {
  const counts = {} as BaselinePlan["counts"];
  for (const a of BASELINE_ACTIONS) counts[a as BaselineAction] = { apply: 0, unchanged: 0, conflict: 0, decide: 0 };
  return counts;
}

/**
 * Plán převzetí stavu: každý řádek balíčku proti snímku DB → `apply` / `unchanged` /
 * `conflict` / `decide`. Neprázdná hodnota v aplikaci se nikdy nepřepíše (rozpor = konflikt).
 * Řádky se plánují nezávisle na sobě proti stavu DB (pořadí v balíčku nehraje roli),
 * jen stejné inventární číslo u dvou `zalozit` je konflikt druhého řádku.
 * `options.simulate: false` = kontrolní součty nad skutečným stavem DB (po provedení).
 */
export function planBaselineImport(rows: BaselineRow[], ctx: BaselineDbContext, options?: BaselineTotalsOptions): BaselinePlan {
  const idx = new PlanIndex(ctx);
  const claimedTags = new Set<string>();
  const counts = emptyCounts();
  const planRows: BaselinePlanRow[] = rows.map((row) => {
    const o = planRow(row, idx, claimedTags);
    counts[row.action][o.state]++;
    return {
      ...row,
      state: o.state,
      itemId: o.itemId ?? null,
      changes: o.state === "apply" ? (o.changes ?? {}) : {},
      conflicts: o.conflicts ?? [],
      roomId: o.roomId ?? null,
      moveKind: o.state === "apply" ? (o.moveKind ?? null) : null,
      categoryId: o.categoryId ?? null,
    };
  });
  return { rows: planRows, counts, totals: computeBaselineTotals(rows, planRows, ctx, options) };
}
