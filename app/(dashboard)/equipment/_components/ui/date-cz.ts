/**
 * Český zápis data pro pole sady modulu Majetek (`DateInput`).
 *
 * Hodnota ve formulářích a datech zůstává ISO `YYYY-MM-DD` (jako `input[type=date].value`); česky
 * („1. 10. 2026“) se jen zobrazuje a ručně zapisuje. Převody na `Date` pracují v místním čase
 * (půlnoc daného dne), aby se datum neposunulo o den kvůli UTC.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** „1. 10. 2026“, „1.10.2026“, „01.10.2026“ (mezery kolem teček volitelné, rok čtyřmístný). */
const CZ_RE = /^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})$/;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Existuje takový den v kalendáři (31. 2. ne, 29. 2. jen v přestupném roce)? */
function isRealDate(year: number, month: number, day: number): boolean {
  // Roky 0–99 by Date přepočítal na 19xx: platné jsou jen roky od 1000.
  if (year < 1000 || month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(year, month, 0).getDate();
  return day <= daysInMonth;
}

function splitIso(iso: string): [number, number, number] | null {
  const m = ISO_RE.exec(iso);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return isRealDate(year, month, day) ? [year, month, day] : null;
}

/** `"2026-10-01"` → `"1. 10. 2026"`; prázdná nebo neplatná hodnota → `""`. */
export function formatCzDate(iso: string): string {
  const parts = splitIso(iso);
  if (!parts) return "";
  const [year, month, day] = parts;
  return `${day}. ${month}. ${year}`;
}

/**
 * Ruční český zápis → ISO. Přijímá `"1. 10. 2026"`, `"1.10.2026"` i `"01.10.2026"`.
 * Neexistující den, jiný tvar (i ISO `"2026-10-01"`) nebo prázdný text → `null`.
 */
export function parseCzDate(text: string): string | null {
  const m = CZ_RE.exec(text.trim());
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!isRealDate(year, month, day)) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** ISO → `Date` v místním čase (půlnoc); prázdná nebo neplatná hodnota → `undefined`. */
export function isoToDate(iso: string): Date | undefined {
  const parts = splitIso(iso);
  if (!parts) return undefined;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

/** `Date` → ISO podle místního data (čas se ignoruje). */
export function dateToIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}
