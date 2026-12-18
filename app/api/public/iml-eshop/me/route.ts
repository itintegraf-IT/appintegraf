import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  isPortalStaffPreview,
  requirePortalSession,
} from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function GET() {
  const authz = await requirePortalSession();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const session = authz.session;

  if (isPortalStaffPreview(session)) {
    const [customer, staff] = await Promise.all([
      prisma.iml_customers.findUnique({
        where: { id: session.customerId },
        select: { id: true, name: true, unit_type: true },
      }),
      prisma.users.findUnique({
        where: { id: session.staffUserId },
        select: { id: true, first_name: true, last_name: true, email: true },
      }),
    ]);
    if (!customer) {
      return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
    }

    const staffName = staff
      ? [staff.first_name, staff.last_name].filter(Boolean).join(" ").trim() ||
        staff.email
      : session.email;

    return NextResponse.json({
      user: {
        id: session.portalUserId,
        email: session.email,
        name: staffName,
        customer_id: customer.id,
        customer_name: customer.name,
        unit_type: customer.unit_type,
        staff_preview: true,
        staff_user_id: session.staffUserId,
        staff_name: staffName,
      },
    });
  }

  const user = await prisma.iml_portal_users.findUnique({
    where: { id: session.portalUserId },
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
      staff_preview: false,
    },
  });
}
