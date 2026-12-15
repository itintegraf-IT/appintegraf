/** Číslo poptávky ve formátu PO-YYYYMMDD-<base36 time>. */
export function genInquiryNumber(now: Date = new Date()): string {
  const y = now.getFullYear();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `PO-${y}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${now
    .getTime()
    .toString(36)
    .toUpperCase()}`;
}
