import { NextRequest, NextResponse } from "next/server";
import {
  denyIfStaffPreview,
  requirePortalSession,
} from "@/lib/iml/portal-auth";
import { cancelPortalOrder } from "@/lib/iml/portal-order-actions";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }
  const denied = denyIfStaffPreview(authz.session);
  if (!denied.ok) {
    return NextResponse.json({ error: denied.error }, { status: denied.status });
  }

  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const result = await cancelPortalOrder({
    orderId: id,
    customerId: authz.session.customerId,
    portalUserId: authz.session.portalUserId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    success: true,
    id: result.id,
    status: result.status,
  });
}
