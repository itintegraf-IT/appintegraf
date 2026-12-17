import { NextResponse } from "next/server";
import { requirePortalSession } from "@/lib/iml/portal-auth";
import { ackPortalNewProducts } from "@/lib/iml/portal-new-products";

export const runtime = "nodejs";

export async function POST() {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const result = await ackPortalNewProducts({
    portalUserId: authz.session.portalUserId,
    customerId: authz.session.customerId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ success: true, seen_at: result.seen_at });
}
