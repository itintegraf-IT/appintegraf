import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { hasModuleAccess } from "@/lib/auth-utils";
import { normalizeImlOrderDocumentKind } from "@/lib/iml-constants";
import { suggestNextOrderNumber } from "@/lib/iml/order-number";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "read"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const kind = normalizeImlOrderDocumentKind(
    req.nextUrl.searchParams.get("document_kind")
  );
  const order_number = await suggestNextOrderNumber(kind);
  return NextResponse.json({ document_kind: kind, order_number });
}
