import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePortalSession } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function GET() {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const user = await prisma.iml_portal_users.findUnique({
    where: { id: authz.session.portalUserId },
    select: {
      id: true,
      email: true,
      name: true,
      customer_id: true,
      iml_customers: { select: { id: true, name: true, unit_type: true } },
    },
  });
  if (!user) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }

  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      customer_id: user.customer_id,
      customer_name: user.iml_customers.name,
      unit_type: user.iml_customers.unit_type,
    },
  });
}
