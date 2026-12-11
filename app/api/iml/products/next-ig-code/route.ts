import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { canAccessMaketyModule } from "@/lib/makety-module-access";
import {
  isIgLabelTypeCode,
  normalizeIgCodeMode,
  suggestNextIgCode,
} from "@/lib/iml/suggest-next-ig-code";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  const canIml = await hasModuleAccess(userId, "iml", "read");
  const canMakety = await canAccessMaketyModule(userId);
  if (!canIml && !canMakety) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const customerId = parseInt(sp.get("customer_id") ?? "", 10);
  const labelType = (sp.get("label_type") ?? "").trim();

  if (!Number.isFinite(customerId) || customerId <= 0) {
    return NextResponse.json({ error: "Chybí customer_id" }, { status: 400 });
  }
  if (!isIgLabelTypeCode(labelType)) {
    return NextResponse.json(
      { error: "Neplatný label_type (očekáváno 01, 02 nebo 03)" },
      { status: 400 }
    );
  }

  const customer = await prisma.iml_customers.findUnique({
    where: { id: customerId },
    select: { id: true, ig_code_prefix: true, ig_code_mode: true },
  });
  if (!customer) {
    return NextResponse.json({ error: "Zákazník nenalezen" }, { status: 404 });
  }

  const mode = normalizeIgCodeMode(customer.ig_code_mode);
  const prefix = customer.ig_code_prefix?.trim() || null;

  // Pro max seq stačí kódy se stejným prefixem (méně dat než celý katalog).
  const prefixFilter = prefix
    ? { ig_code: { startsWith: `${prefix}-` } }
    : { ig_code: { not: null } };

  const products = await prisma.iml_products.findMany({
    where: prefixFilter,
    select: { ig_code: true },
  });
  const existingIgCodes = products
    .map((p) => p.ig_code)
    .filter((c): c is string => !!c?.trim());

  const result = suggestNextIgCode({
    mode,
    prefix,
    labelType,
    existingIgCodes,
  });

  return NextResponse.json(result);
}
