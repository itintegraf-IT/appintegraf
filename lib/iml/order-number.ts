import { prisma } from "@/lib/db";
import {
  normalizeImlOrderDocumentKind,
  type ImlOrderDocumentKind,
} from "@/lib/iml-constants";

/** Prefix N/A v čísle objednávky podle typu dokumentu. */
export function orderNumberPrefixForKind(kind: ImlOrderDocumentKind): "N" | "A" {
  return kind === "nabidka" ? "N" : "A";
}

/**
 * Navrhne další `N-YYYY-#####` / `A-YYYY-#####` unikátní vůči existujícím číslům.
 */
export async function suggestNextOrderNumber(
  documentKind: unknown,
  year = new Date().getFullYear()
): Promise<string> {
  const kind = normalizeImlOrderDocumentKind(documentKind);
  const prefix = orderNumberPrefixForKind(kind);
  const head = `${prefix}-${year}-`;

  const rows = await prisma.iml_orders.findMany({
    where: { order_number: { startsWith: head } },
    select: { order_number: true },
    take: 5000,
  });

  let maxSeq = 0;
  const re = new RegExp(`^${prefix}-${year}-(\\d{1,8})$`);
  for (const row of rows) {
    const m = row.order_number.trim().match(re);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }

  const next = maxSeq + 1;
  return `${head}${String(next).padStart(5, "0")}`;
}
