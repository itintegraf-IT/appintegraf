/**
 * Import cen drobného majetku z exportu ABRA Gen (Excel) — čtení listu a plán změn.
 * Čistá logika bez DB: route načte položky, naplánuje a v transakci zapíše.
 * Párování podle inventárního čísla (bez mezer, bez ohledu na velikost písmen).
 */

import * as XLSX from "xlsx";
import { normalizeHeader } from "@/lib/equipment/excel-import";

/**
 * Hlavičky sloupců exportu. Pořadí = priorita (delší, konkrétnější název vyhrává nad obecným).
 * Nový název sloupce z Gen = přidat jeden řetězec sem.
 */
export const PRICE_IMPORT_HEADERS = {
  assetTag: ["Inventární číslo", "Inv. číslo", "Číslo"],
  price: ["Pořizovací cena", "Cena"],
  purchaseDate: ["Datum pořízení", "Datum zařazení"],
} as const;

/** Odepisovaný majetek (vede ho ABRA Gen) — cena nad tuto hranici je jen upozornění. */
export const PRICE_IMPORT_THRESHOLD = 80000;
/** Horní mez sloupce Decimal(10,2). */
const MAX_PRICE_CENTS = 9_999_999_999;
/** Kolik prvních řádků prohledat při hledání hlavičky (export může mít nad tabulkou titulek). */
const HEADER_SCAN_ROWS = 10;
export const PRICE_IMPORT_MAX_ROWS = 20000;

export type PriceRow = { assetTag: string; price: string; purchaseDate: string | null; rowNumber: number };
export type PriceRowError = { rowNumber: number; error: string; assetTag?: string };
export type PriceSheetColumns = { assetTag: string; price: string; purchaseDate: string | null };
export type PriceSheetResult = {
  rows: PriceRow[];
  errors: PriceRowError[];
  /** Chyba celého souboru (nečitelný, chybí sloupce) — pak nejsou žádné řádky. */
  fileError: string | null;
  /** Názvy sloupců, podle kterých se četlo (pro kontrolu v náhledu). */
  columns: PriceSheetColumns | null;
};

export type PricePlanRow = {
  itemId: number;
  assetTag: string;
  oldPrice: string | null;
  newPrice: string;
  oldDate: string | null;
  newDate: string | null;
  conflict: boolean;
  overThreshold: boolean;
  rowNumber: number;
};
export type PricePlanItem = {
  id: number;
  asset_tag: string | null;
  purchase_price: string | null;
  purchase_date: string | null;
};
export type PricePlan = {
  matched: PricePlanRow[];
  /** Inventární čísla z exportu, která v evidenci nejsou. */
  unmatched: string[];
  /** Čísla, která jsou v exportu víckrát (nebo mají i chybný řádek) — nepárují se. */
  duplicates: string[];
  /** Stejná cena i datum — není co měnit. */
  unchanged: string[];
  /** Číslo odpovídá po normalizaci více položkám — nepáruje se. */
  ambiguous: string[];
};

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Klíč pro párování inventárního čísla: bez mezer (i NBSP), velká písmena. */
export function normalizeAssetTagKey(raw: string): string {
  return String(raw ?? "")
    .replace(/[\s  ]+/g, "")
    .toUpperCase();
}

function centsToString(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/** Cena z buňky → "1250.50". Číslo i český zápis („1 250,50 Kč“); záporná, nečíselná a nad limit DB = chyba. */
export function parsePriceCell(raw: unknown): Parsed<string> {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false, error: "Cena není číslo" };
    if (raw < 0) return { ok: false, error: "Cena je záporná" };
    const cents = Math.round(raw * 100);
    if (cents > MAX_PRICE_CENTS) return { ok: false, error: "Cena je příliš vysoká" };
    return { ok: true, value: centsToString(cents) };
  }
  const text = String(raw ?? "")
    .replace(/kč|czk/gi, "")
    .replace(/[\s  ]+/g, "");
  if (!text) return { ok: false, error: "Chybí cena" };
  if (/^[-−]/.test(text)) return { ok: false, error: "Cena je záporná" };
  // Oba oddělovače: tečka = tisíce, čárka = desetiny („1.250,50“).
  const normalized = text.includes(",") && text.includes(".") ? text.replace(/\./g, "").replace(",", ".") : text.replace(",", ".");
  const m = normalized.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return { ok: false, error: "Cena není číslo" };
  const whole = m[1].replace(/^0+(?=\d)/, "");
  if (whole.length > 8) return { ok: false, error: "Cena je příliš vysoká" };
  return { ok: true, value: `${whole}.${(m[2] ?? "").padEnd(2, "0")}` };
}

function isoDate(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Datum pořízení z buňky → "yyyy-mm-dd" (sériové číslo Excelu, Date, „d. m. yyyy“); prázdné = null. */
export function parsePurchaseDateCell(raw: unknown): Parsed<string | null> {
  const invalid = { ok: false as const, error: "Neplatné datum pořízení" };
  if (raw == null) return { ok: true, value: null };
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return invalid;
    const iso = isoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    return iso ? { ok: true, value: iso } : invalid;
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 1) return invalid;
    const parts = XLSX.SSF.parse_date_code(Math.floor(raw));
    const iso = parts ? isoDate(parts.y, parts.m, parts.d) : null;
    return iso ? { ok: true, value: iso } : invalid;
  }
  const text = String(raw).replace(/[  ]/g, " ").trim();
  if (!text) return { ok: true, value: null };
  const cz = text.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const value = cz ? isoDate(+cz[3], +cz[2], +cz[1]) : iso ? isoDate(+iso[1], +iso[2], +iso[3]) : null;
  return value ? { ok: true, value } : invalid;
}

/** Index sloupce podle aliasů (první alias, který v řádku je, vyhrává). */
function findColumn(headers: string[], aliases: readonly string[]): number {
  const normalized = headers.map((h) => normalizeHeader(h));
  for (const alias of aliases) {
    const idx = normalized.indexOf(normalizeHeader(alias));
    if (idx >= 0) return idx;
  }
  return -1;
}

type SheetColumns = { headerRow: number; assetTag: number; price: number; purchaseDate: number };

function findHeader(text: unknown[][]): SheetColumns | null {
  for (let i = 0; i < Math.min(text.length, HEADER_SCAN_ROWS); i++) {
    const headers = (text[i] ?? []).map((h) => String(h ?? ""));
    const assetTag = findColumn(headers, PRICE_IMPORT_HEADERS.assetTag);
    const price = findColumn(headers, PRICE_IMPORT_HEADERS.price);
    if (assetTag >= 0 && price >= 0 && assetTag !== price) {
      return { headerRow: i, assetTag, price, purchaseDate: findColumn(headers, PRICE_IMPORT_HEADERS.purchaseDate) };
    }
  }
  return null;
}

/**
 * Skutečný rozsah listu podle buněk s hodnotou. Exporty mívají rozsah přes celé sloupce
 * (A1:H1048576 kvůli formátování) — bez ořezu by se prázdné řádky převáděly milionkrát.
 * Začátek zůstává A1, aby čísla řádků odpovídala Excelu.
 */
export function usedRange(ws: XLSX.WorkSheet): string | null {
  let maxR = -1;
  let maxC = -1;
  for (const key of Object.keys(ws)) {
    if (key.startsWith("!")) continue;
    const cell = ws[key] as XLSX.CellObject | undefined;
    if (!cell || cell.t === "z" || cell.v == null || cell.v === "") continue;
    const { r, c } = XLSX.utils.decode_cell(key);
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  if (maxR < 0) return null;
  return XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
}

const MISSING_COLUMNS = `V souboru chybí sloupce inventárního čísla a ceny (očekáváno např. „${PRICE_IMPORT_HEADERS.assetTag[0]}“ a „${PRICE_IMPORT_HEADERS.price[0]}“).`;

/** Přečte export z ABRA Gen: první list, který má sloupce inventárního čísla a ceny. */
export function parseGenPriceSheet(buf: Buffer | Uint8Array): PriceSheetResult {
  const empty = (fileError: string): PriceSheetResult => ({ rows: [], errors: [], fileError, columns: null });
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  } catch {
    return empty("Soubor se nepodařilo přečíst — nahrajte export z ABRA Gen ve formátu Excel.");
  }

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const range = usedRange(ws);
    if (!range) continue;
    // Text (jak ho vidí uživatel) pro hlavičky a čísla; syrové hodnoty pro cenu a datum.
    const opts = { header: 1 as const, defval: "", blankrows: true, range };
    const text = XLSX.utils.sheet_to_json(ws, { ...opts, raw: false }) as unknown[][];
    const cols = findHeader(text);
    if (!cols) continue;
    if (text.length - cols.headerRow - 1 > PRICE_IMPORT_MAX_ROWS) {
      return empty(`Soubor má víc než ${PRICE_IMPORT_MAX_ROWS} řádků — rozdělte ho.`);
    }
    const raw = XLSX.utils.sheet_to_json(ws, { ...opts, raw: true }) as unknown[][];

    const headers = (text[cols.headerRow] ?? []).map((h) => String(h ?? ""));
    const rows: PriceRow[] = [];
    const errors: PriceRowError[] = [];
    for (let i = cols.headerRow + 1; i < text.length; i++) {
      const rowNumber = i + 1;
      const assetTag = String(text[i]?.[cols.assetTag] ?? "")
        .replace(/[\s  ]+/g, " ")
        .trim();
      // Prázdné číslo = součtový nebo prázdný řádek exportu, ne chyba.
      if (!assetTag) continue;
      if (assetTag.length > 40) {
        errors.push({ rowNumber, assetTag, error: "Inventární číslo je delší než 40 znaků" });
        continue;
      }
      const price = parsePriceCell(raw[i]?.[cols.price]);
      if (!price.ok) {
        errors.push({ rowNumber, assetTag, error: price.error });
        continue;
      }
      const date = cols.purchaseDate >= 0 ? parsePurchaseDateCell(raw[i]?.[cols.purchaseDate]) : { ok: true as const, value: null };
      if (!date.ok) {
        errors.push({ rowNumber, assetTag, error: date.error });
        continue;
      }
      rows.push({ assetTag, price: price.value, purchaseDate: date.value, rowNumber });
    }
    return {
      rows,
      errors,
      fileError: null,
      columns: {
        assetTag: headers[cols.assetTag],
        price: headers[cols.price],
        purchaseDate: cols.purchaseDate >= 0 ? headers[cols.purchaseDate] : null,
      },
    };
  }
  return empty(MISSING_COLUMNS);
}

function samePrice(a: string, b: string): boolean {
  return Number(a).toFixed(2) === Number(b).toFixed(2);
}

/**
 * Plán importu: co se zapíše (matched), co nejde spárovat a co se nemění.
 * `conflict` = položka už má jinou cenu (přepis jen vědomě); změna jen data u stejné ceny je běžná změna.
 * Prázdné datum v exportu uložené datum nemaže.
 */
export function planPriceImport(
  rows: PriceRow[],
  items: PricePlanItem[],
  options: { excludeTags?: string[] } = {}
): PricePlan {
  const byKey = new Map<string, PricePlanItem | null>();
  for (const it of items) {
    if (!it.asset_tag) continue;
    const key = normalizeAssetTagKey(it.asset_tag);
    if (!key) continue;
    byKey.set(key, byKey.has(key) ? null : it);
  }

  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = normalizeAssetTagKey(r.assetTag);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const tag of options.excludeTags ?? []) {
    const key = normalizeAssetTagKey(tag);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const plan: PricePlan = { matched: [], unmatched: [], duplicates: [], unchanged: [], ambiguous: [] };
  const reported = new Set<string>();
  for (const r of rows) {
    const key = normalizeAssetTagKey(r.assetTag);
    if ((counts.get(key) ?? 0) > 1) {
      if (!reported.has(key)) plan.duplicates.push(key);
      reported.add(key);
      continue;
    }
    const target = byKey.get(key);
    if (target === null) {
      plan.ambiguous.push(r.assetTag);
      continue;
    }
    if (!target) {
      plan.unmatched.push(r.assetTag);
      continue;
    }
    const assetTag = target.asset_tag ?? r.assetTag;
    const oldPrice = target.purchase_price == null ? null : Number(target.purchase_price).toFixed(2);
    const oldDate = target.purchase_date;
    const newDate = r.purchaseDate ?? oldDate;
    const priceSame = oldPrice != null && samePrice(oldPrice, r.price);
    if (priceSame && newDate === oldDate) {
      plan.unchanged.push(assetTag);
      continue;
    }
    plan.matched.push({
      itemId: target.id,
      assetTag,
      oldPrice,
      newPrice: r.price,
      oldDate,
      newDate,
      conflict: oldPrice != null && !priceSame,
      overThreshold: Number(r.price) > PRICE_IMPORT_THRESHOLD,
      rowNumber: r.rowNumber,
    });
  }
  return plan;
}
