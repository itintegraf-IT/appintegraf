import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePortalSession } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function GET() {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const addresses = await prisma.iml_customer_shipping_addresses.findMany({
    where: { customer_id: authz.session.customerId },
    orderBy: [{ is_default: "desc" }, { label: "asc" }, { id: "asc" }],
    select: {
      id: true,
      label: true,
      recipient: true,
      street: true,
      city: true,
      postal_code: true,
      country: true,
      is_default: true,
    },
  });

  return NextResponse.json({ addresses });
}
