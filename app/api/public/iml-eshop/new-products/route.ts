import { NextResponse } from "next/server";
import { requirePortalSession } from "@/lib/iml/portal-auth";
import { listPortalNewProducts } from "@/lib/iml/portal-new-products";

export const runtime = "nodejs";

export async function GET() {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const result = await listPortalNewProducts({
    portalUserId: authz.session.portalUserId,
    customerId: authz.session.customerId,
  });

  return NextResponse.json({
    products: result.products.map((p) => ({
      id: p.id,
      ig_code: p.ig_code,
      client_name: p.client_name,
      ig_short_name: p.ig_short_name,
      created_at: p.created_at,
    })),
    seen_at: result.seen_at,
    initialized: result.initialized,
  });
}
