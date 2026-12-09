/**
 * Převzetí stavu majetku — čtení balíčku (sešit, list `Převzetí`). Čistá funkce bez DB.
 * Buňky v různých formátech: inventární číslo jako číslo i text, cena s čárkou/mezerou
 * i jako číslo, datum jako sériové číslo Excelu i „d. m. yyyy“.
 */

import * as XLSX from "xlsx";
import { normalizeHeader, stripDiacritics } from "@/lib/equipment/excel-import";
import { parsePriceCell, parsePurchaseDateCell, usedRange } from "@/lib/equipment/price-import";
import { isCostCenterCode } from "@/lib/equipment/cost-centers";
import { BASELINE_ACTIONS, type BaselineAction, type BaselineRow, type BaselineSheetResult } from "./types";

export const BASELINE_MAX_ROWS = 20000;
export const BASELINE_SHEET_NAME = "Převzetí";
/** Kolik prvních řádků prohledat při hledání hlavičky (nad tabulkou může být titulek). */
const HEADER_SCAN_ROWS = 10;
const MAX_QUANTITY = 100000;

/** Hlavičky sloupců (porovnání přes `normalizeHeader`). Pořadí aliasů = priorita. */
export const BASELINE_COLUMNS = {
  action: ["Akce"],
  source: ["Zdroj"],
  assetTag: ["Inv. číslo", "Inventární číslo"],
  name: ["Název"],
  category: ["Skupina"],
  quantity: ["Ks"],
  oldQuantity: ["Původní ks"],
  unitPrice: ["Pořizovací cena (Kč/ks bez DPH)", "Pořizovací cena"],
  purchaseDate: ["Datum pořízení"],
  inServiceDate: ["Datum zařazení"],
  costCenter: ["Středisko"],
  glAccount: ["Účet"],
  roomCode: ["Kód místnosti"],
  document: ["Doklad"],
  supplier: ["Dodavatel"],
  reason: ["Důvod"],
  date: ["Datum"],
  note: ["Poznámka"],
} as const;

type ColumnKey = keyof typeof BASELINE_COLUMNS;
type ColumnIndex = Record<ColumnKey, number>;
/** Bez těchto sloupců list není balíček. */
const REQUIRED_COLUMNS: ColumnKey[] = ["action", "source", "assetTag"];

/** Délky podle sloupců DB (`equipment_items`). */
const MAX_LENGTH: Partial<Record<ColumnKey, { max: number; label: string }>> = {
  source: { max: 200, label: "Zdroj" },
  assetTag: { max: 40, label: "Inventární číslo" },
  name: { max: 200, label: "Název" },
  category: { max: 200, label: "Skupina" },
  glAccount: { max: 10, label: "Účet" },
  roomCode: { max: 40, label: "Kód místnosti" },
  document: { max: 255, label: "Doklad" },
  supplier: { max: 200, label: "Dodavatel" },
};
/** `Doklad` u založení jde do `invoice_number` (VARCHAR 100). */
const MAX_INVOICE_LENGTH = 100;

const ACTION_BY_KEY = new Map<string, BaselineAction>(BASELINE_ACTIONS.map((a) => [a, a]));
const fileError = (error: string): BaselineSheetResult => ({ rows: [], errors: [{ rowNumber: 0, error }] });

function findColumns(headerRow: unknown[]): ColumnIndex | null {
  const normalized = headerRow.map((h) => normalizeHeader(String(h ?? "")));
  const index = {} as ColumnIndex;
  for (const key of Object.keys(BASELINE_COLUMNS) as ColumnKey[]) {
    index[key] = -1;
    for (const alias of BASELINE_COLUMNS[key]) {
      const i = normalized.indexOf(normalizeHeader(alias));
      if (i >= 0) {
        index[key] = i;
        break;
      }
    }
  }
  return REQUIRED_COLUMNS.every((k) => index[k] >= 0) ? index : null;
}

function pickSheet(wb: XLSX.WorkBook): XLSX.WorkSheet | undefined {
  const wanted = normalizeHeader(BASELINE_SHEET_NAME);
  const name = wb.SheetNames.find((n) => normalizeHeader(n) === wanted) ?? wb.SheetNames[0];
  return name ? wb.Sheets[name] : undefined;
}

/** Text buňky: celé číslo bez formátování (inventární číslo, kód, účet), jinak zobrazený text; mezery sloučené. */
function cellText(raw: unknown, text: unknown): string | null {
  const s = typeof raw === "number" && Number.isSafeInteger(raw) ? String(raw) : String(text ?? "");
  const out = s.replace(/[\s  ]+/g, " ").trim();
  return out === "" ? null : out;
}

/** Dlouhý text (poznámka, důvod): zachová řádky, ořízne okraje. */
function cellLongText(text: unknown): string | null {
  const out = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  return out === "" ? null : out;
}

function isBlank(raw: unknown): boolean {
  return raw == null || (typeof raw === "string" && raw.replace(/[\s  ]+/g, "") === "");
}

function parseQuantity(raw: unknown): { ok: true; value: number | null } | { ok: false } {
  if (isBlank(raw)) return { ok: true, value: null };
  let n: number;
  if (typeof raw === "number") n = raw;
  else {
    const s = String(raw).replace(/[\s  ]+/g, "");
    if (!/^\d+$/.test(s)) return { ok: false };
    n = Number(s);
  }
  return Number.isInteger(n) && n >= 0 && n <= MAX_QUANTITY ? { ok: true, value: n } : { ok: false };
}

const DATE_LABEL = {
  purchaseDate: "datum pořízení",
  inServiceDate: "datum zařazení",
  date: "datum",
} as const;

/**
 * Přečte balíček převzetí stavu: list `Převzetí` (jinak první list), hlavička v prvních
 * 10 řádcích. Chybný řádek jde do `errors` (s číslem řádku v Excelu), ne do `rows`.
 */
export function parseBaselineSheet(buf: Buffer | Uint8Array): BaselineSheetResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  } catch {
    return fileError("Soubor se nepodařilo přečíst — nahrajte balíček ve formátu Excel.");
  }
  const ws = pickSheet(wb);
  const range = ws ? usedRange(ws) : null;
  if (!ws || !range) return fileError(`List „${BASELINE_SHEET_NAME}“ je prázdný.`);

  const opts = { header: 1 as const, defval: "", blankrows: true, range };
  const text = XLSX.utils.sheet_to_json(ws, { ...opts, raw: false }) as unknown[][];

  let headerRow = -1;
  let cols: ColumnIndex | null = null;
  for (let i = 0; i < Math.min(text.length, HEADER_SCAN_ROWS); i++) {
    cols = findColumns(text[i] ?? []);
    if (cols) {
      headerRow = i;
      break;
    }
  }
  if (!cols) {
    return fileError("V listu chybí hlavička balíčku (sloupce „Akce“, „Zdroj“ a „Inv. číslo“).");
  }
  if (text.length - headerRow - 1 > BASELINE_MAX_ROWS) {
    return fileError(`Soubor má víc než ${BASELINE_MAX_ROWS} řádků — rozdělte ho.`);
  }
  const raw = XLSX.utils.sheet_to_json(ws, { ...opts, raw: true }) as unknown[][];

  const rows: BaselineRow[] = [];
  const errors: BaselineSheetResult["errors"] = [];
  const seenSources = new Map<string, number>();
  const c = cols;

  for (let i = headerRow + 1; i < text.length; i++) {
    const rowNumber = i + 1;
    const rawRow = raw[i] ?? [];
    const textRow = text[i] ?? [];
    if (rawRow.every(isBlank)) continue;

    const rawOf = (k: ColumnKey) => (c[k] >= 0 ? rawRow[c[k]] : undefined);
    const textOf = (k: ColumnKey) => (c[k] >= 0 ? cellText(rawRow[c[k]], textRow[c[k]]) : null);
    const fail = (error: string) => errors.push({ rowNumber, error });

    const source = textOf("source");
    const firstRowOfSource = source != null ? seenSources.get(source) : undefined;
    if (source != null && firstRowOfSource === undefined) seenSources.set(source, rowNumber);

    const actionText = textOf("action");
    if (actionText == null) {
      fail("Chybí akce");
      continue;
    }
    const action = ACTION_BY_KEY.get(stripDiacritics(actionText).toLowerCase().replace(/\s+/g, ""));
    if (!action) {
      fail(`Neznámá akce „${actionText}“`);
      continue;
    }
    if (source == null) {
      fail("Chybí Zdroj");
      continue;
    }
    if (firstRowOfSource !== undefined) {
      fail(`Duplicitní Zdroj „${source}“ (už na řádku ${firstRowOfSource})`);
      continue;
    }

    const assetTag = textOf("assetTag");
    if (assetTag == null && action !== "zalozit" && action !== "rozhodnout") {
      fail("Chybí inventární číslo");
      continue;
    }

    const values = {
      source,
      assetTag,
      name: textOf("name"),
      category: textOf("category"),
      costCenter: textOf("costCenter"),
      glAccount: textOf("glAccount"),
      roomCode: textOf("roomCode"),
      document: textOf("document"),
      supplier: textOf("supplier"),
    };
    const tooLong = (Object.keys(values) as (keyof typeof values)[]).find((k) => {
      const limit = MAX_LENGTH[k];
      return limit != null && values[k] != null && values[k]!.length > limit.max;
    });
    if (tooLong) {
      const limit = MAX_LENGTH[tooLong]!;
      fail(`${limit.label} je delší než ${limit.max} znaků`);
      continue;
    }
    if (action === "zalozit" && values.document != null && values.document.length > MAX_INVOICE_LENGTH) {
      fail(`Doklad je delší než ${MAX_INVOICE_LENGTH} znaků`);
      continue;
    }

    const quantity = parseQuantity(rawOf("quantity"));
    if (!quantity.ok) {
      fail("Neplatný počet kusů");
      continue;
    }
    const oldQuantity = parseQuantity(rawOf("oldQuantity"));
    if (!oldQuantity.ok) {
      fail("Neplatný původní počet kusů");
      continue;
    }

    let unitPrice: string | null = null;
    const priceRaw = rawOf("unitPrice");
    if (!isBlank(priceRaw)) {
      const price = parsePriceCell(priceRaw);
      if (!price.ok) {
        fail(price.error);
        continue;
      }
      unitPrice = price.value;
    }

    const dates: Record<keyof typeof DATE_LABEL, string | null> = { purchaseDate: null, inServiceDate: null, date: null };
    let dateError: string | null = null;
    for (const k of Object.keys(DATE_LABEL) as (keyof typeof DATE_LABEL)[]) {
      const parsed = parsePurchaseDateCell(rawOf(k) ?? null);
      if (!parsed.ok) {
        dateError = `Neplatné ${DATE_LABEL[k]}`;
        break;
      }
      dates[k] = parsed.value;
    }
    if (dateError) {
      fail(dateError);
      continue;
    }

    if (values.costCenter != null && !isCostCenterCode(values.costCenter)) {
      fail(`Neznámé středisko ${values.costCenter}`);
      continue;
    }

    // Povinné údaje podle akce (co by jinak šlo zapsat jen napůl).
    let missing: string | null = null;
    if (action === "kusy" && (quantity.value == null || oldQuantity.value == null)) missing = "Chybí Ks nebo Původní ks";
    else if ((action === "umistit" || action === "presunout") && values.roomCode == null) missing = "Chybí kód místnosti";
    else if ((action === "umistit" || action === "presunout" || action === "vyradit") && dates.date == null) missing = "Chybí datum";
    else if (action === "zalozit" && values.name == null) missing = "Chybí název";
    else if (action === "zalozit" && values.category == null) missing = "Chybí skupina";
    else if (action === "zalozit" && quantity.value === 0) missing = "Počet kusů musí být alespoň 1";
    if (missing) {
      fail(missing);
      continue;
    }

    rows.push({
      rowNumber,
      action,
      ...values,
      quantity: quantity.value,
      oldQuantity: oldQuantity.value,
      unitPrice,
      purchaseDate: dates.purchaseDate,
      inServiceDate: dates.inServiceDate,
      reason: c.reason >= 0 ? cellLongText(textRow[c.reason]) : null,
      date: dates.date,
      note: c.note >= 0 ? cellLongText(textRow[c.note]) : null,
    });
  }
  return { rows, errors };
}
