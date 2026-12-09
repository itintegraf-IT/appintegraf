/**
 * Terénní obrazovka inventury skupiny — čisté funkce pro zobrazení (popisky stavů, místnosti,
 * počitadla, rozdíly, hlášky po skenu). Bez importů z DB (smí do klientských komponent).
 */

import { summarizeInventoryLines } from "@/lib/equipment/inventory-rules";
import type { StatusTone } from "@/lib/equipment/inventory-status";

/** Řádek inventury, jak ho server předá terénní obrazovce. */
export type FieldViewLine = {
  id: number;
  itemId: number;
  name: string;
  assetTag: string | null;
  photoUrl: string | null;
  /** missing | found | unexpected | extra */
  status: string;
  /** scan | manual | document | null */
  foundMethod: string | null;
  expectedRoomId: number | null;
  expectedRoomName: string | null;
  foundRoomId: number | null;
  foundRoomName: string | null;
  /** Místnost položky v evidenci teď (může se lišit od očekávané při založení). */
  itemRoomId: number | null;
  expectedQty: number | null;
  countedQty: number | null;
  /** Počítaná položka (množství > 1) — po skenu se zadává zjištěný počet. */
  isCounted: boolean;
  explanation: string | null;
  /** dispose | move | null */
  proposedAction: string | null;
  /** Poznámka řádku (u inventury dokladem číslo dokladu). */
  note: string | null;
};

/** Popisek stavu řádku: Chybí · Nalezeno · Nalezeno jinde · Navíc · Ověřeno dokladem. */
export function fieldLineLabel(line: { status: string; foundMethod: string | null }): {
  label: string;
  tone: StatusTone;
} {
  switch (line.status) {
    case "missing":
      return { label: "Chybí", tone: "danger" };
    case "found":
      return line.foundMethod === "document"
        ? { label: "Ověřeno dokladem", tone: "success" }
        : { label: "Nalezeno", tone: "success" };
    case "unexpected":
      return { label: "Nalezeno jinde", tone: "warning" };
    case "extra":
      return { label: "Navíc", tone: "warning" };
    default:
      return { label: "Neznámý stav", tone: "neutral" };
  }
}

export const PROPOSED_ACTION_LABELS: Record<string, string> = {
  dispose: "Návrh: vyřadit",
  move: "Návrh: přesunout do zjištěné místnosti",
};

export type FieldRoomGroup = {
  /** null = „Bez místnosti“ (položka nemá v evidenci místnost). */
  roomId: number | null;
  roomName: string;
  total: number;
  remaining: number;
  lines: FieldViewLine[];
};

const collator = new Intl.Collator("cs");

/**
 * Očekávané položky po místnostech (podle místnosti při založení inventury), řazené podle názvu,
 * „Bez místnosti“ na konci. Řádky „navíc“ do seznamu očekávaných nepatří.
 */
export function groupLinesByRoom(lines: FieldViewLine[]): FieldRoomGroup[] {
  const groups = new Map<number | null, FieldRoomGroup>();
  for (const line of lines) {
    if (line.status === "extra") continue;
    const key = line.expectedRoomId;
    let group = groups.get(key);
    if (!group) {
      group = {
        roomId: key,
        roomName: key == null ? "Bez místnosti" : (line.expectedRoomName ?? "Místnost"),
        total: 0,
        remaining: 0,
        lines: [],
      };
      groups.set(key, group);
    }
    group.total++;
    if (line.status === "missing") group.remaining++;
    group.lines.push(line);
  }
  const withRoom = [...groups.values()].filter((g) => g.roomId != null);
  withRoom.sort((a, b) => collator.compare(a.roomName, b.roomName));
  const noRoom = groups.get(null);
  return noRoom ? [...withRoom, noRoom] : withRoom;
}

export type FieldCounters = {
  /** Nalezeno z očekávaných (i nalezeno jinde). */
  found: number;
  expected: number;
  remaining: number;
  extra: number;
  /** Místnosti, kde už nic nezbývá / všechny místnosti (bez „Bez místnosti“). */
  roomsDone: number;
  roomsTotal: number;
};

export function fieldCounters(lines: FieldViewLine[]): FieldCounters {
  const summary = summarizeInventoryLines(lines.map((l) => ({ line_status: l.status })));
  const rooms = groupLinesByRoom(lines).filter((g) => g.roomId != null);
  return {
    found: summary.foundExpected,
    expected: summary.expected,
    remaining: summary.missing,
    extra: summary.extra,
    roomsDone: rooms.filter((g) => g.remaining === 0).length,
    roomsTotal: rooms.length,
  };
}

/** Počítaná položka se zjištěným počtem jiným než evidovaným. */
export function hasCountDifference(line: Pick<FieldViewLine, "countedQty" | "expectedQty">): boolean {
  return line.countedQty != null && line.expectedQty != null && line.countedQty !== line.expectedQty;
}

/**
 * „Zbývá spočítat“: počítaná položka nalezená skenem nebo ručně bez zjištěného počtu — brání odevzdání
 * (stejně jako `needsCountedQty` v `submitBlockers`; `isCounted` počítá server přes `isCountedLine`).
 */
export function needsCount(
  line: Pick<FieldViewLine, "status" | "foundMethod" | "countedQty" | "isCounted">
): boolean {
  return (
    line.isCounted &&
    line.status !== "missing" &&
    (line.foundMethod === "scan" || line.foundMethod === "manual") &&
    line.countedQty == null
  );
}

/** Rozdíly = chybí, nalezeno jinde, navíc, jiný počet, zbývá spočítat. */
export function isDifference(
  line: Pick<FieldViewLine, "status" | "countedQty" | "expectedQty" | "foundMethod" | "isCounted">
): boolean {
  return (
    line.status === "missing" ||
    line.status === "unexpected" ||
    line.status === "extra" ||
    hasCountDifference(line) ||
    needsCount(line)
  );
}

/** Druh rozdílu pro popisek karty (stav řádku, u nalezených jiný počet / zbývá spočítat). */
export function differenceLabel(line: FieldViewLine): string {
  if (line.status === "found" && needsCount(line)) return "Zbývá spočítat";
  if (line.status === "found" && hasCountDifference(line)) return "Jiný počet";
  return fieldLineLabel(line).label;
}

/** Chybějící řádek bez vysvětlení brání odevzdání (stejně jako `submitBlockers`). */
export function needsExplanation(line: FieldViewLine): boolean {
  return line.status === "missing" && !line.explanation?.trim();
}

/** „Zapsat místnost“: položka v evidenci místnost nemá a inventura ji našla v místnosti. */
export function canAssignRoom(line: FieldViewLine): boolean {
  return line.status !== "missing" && line.itemRoomId == null && line.foundRoomId != null;
}

/** „Přesunout“: nalezeno jinde a položka v evidenci ještě není ve zjištěné místnosti. */
export function canMoveToFoundRoom(line: FieldViewLine): boolean {
  return line.status === "unexpected" && line.foundRoomId != null && line.itemRoomId !== line.foundRoomId;
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Hledání pro „Najít ručně“: chybějící řádky podle názvu nebo inventárního čísla (bez diakritiky). */
export function searchMissingLines(lines: FieldViewLine[], query: string, limit = 50): FieldViewLine[] {
  const q = normalize(query);
  const missing = lines.filter((l) => l.status === "missing");
  const hits = q
    ? missing.filter((l) => normalize(l.name).includes(q) || (l.assetTag != null && normalize(l.assetTag).includes(q)))
    : missing;
  return hits.slice(0, limit);
}

export type ScanResponse = {
  decision?: string;
  line?: { name: string; status: string; expectedRoomName: string | null; foundRoomName: string | null };
  categoryName?: string | null;
  responsibleName?: string | null;
  requiresCount?: boolean;
};

export type ScanFeedbackTone = "success" | "warning" | "info" | "error";

/** Hláška nad kamerou po skenu položky (ikona + text; nikdy jen barva). */
export function scanFeedback(res: ScanResponse): { tone: ScanFeedbackTone; text: string } {
  const name = res.line?.name ?? "Položka";
  switch (res.decision) {
    case "found":
      return { tone: "success", text: `Nalezeno: ${name}` };
    case "found_no_room":
      return { tone: "success", text: `Nalezeno: ${name} — v evidenci nemá místnost. Můžete ji zapsat.` };
    case "found_elsewhere":
      return {
        tone: "warning",
        text: `Nalezeno jinde: ${name} — v evidenci je v místnosti ${res.line?.expectedRoomName ?? "jiné"}. Evidence se nemění, přesun lze udělat v Rozdílech.`,
      };
    case "extra":
      return { tone: "warning", text: `Navíc: ${name} — není v seznamu inventury, zapsáno jako navíc.` };
    case "already": {
      const label = res.line ? fieldLineLabel({ status: res.line.status, foundMethod: null }).label : "";
      return { tone: "info", text: `Už zjištěno: ${name}${label ? ` (${label})` : ""}. Nic se nezměnilo.` };
    }
    case "other_category": {
      const group = res.categoryName ? `do skupiny ${res.categoryName}` : "do jiné skupiny";
      const person = res.responsibleName ? ` (zodpovědný ${res.responsibleName})` : "";
      return { tone: "info", text: `Položka patří ${group}${person}. Nic se nezapsalo.` };
    }
    default:
      return { tone: "info", text: "Sken zpracován." };
  }
}
