import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { hasImlEshopAdmin } from "@/lib/iml-permissions";
import {
  applyPortalSessionCookie,
  signPortalStaffPreviewSession,
} from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }

  const staffUserId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(staffUserId, "iml", "read"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }
  if (!(await hasImlEshopAdmin(staffUserId))) {
    return NextResponse.json({ error: "Nemáte oprávnění správce e-shopu" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { customerId?: number };
  const customerId = Number(body.customerId);
  if (!Number.isFinite(customerId) || customerId <= 0) {
    return NextResponse.json({ error: "Neplatné customerId" }, { status: 400 });
  }

  const customer = await prisma.iml_customers.findUnique({
    where: { id: customerId },
    select: { id: true, name: true },
  });
  if (!customer) {
    return NextResponse.json({ error: "Zákazník nenalezen" }, { status: 404 });
  }

  const staff = await prisma.users.findUnique({
    where: { id: staffUserId },
    select: { email: true, first_name: true, last_name: true },
  });
  const email =
    staff?.email ||
    session.user.email ||
    `staff-${staffUserId}@integraf.local`;

  const token = await signPortalStaffPreviewSession({
    staffUserId,
    customerId: customer.id,
    email,
  });

  const res = NextResponse.json({
    ok: true,
    customer_id: customer.id,
    customer_name: customer.name,
    redirect: "/public/iml-eshop",
  });
  applyPortalSessionCookie(res, token);
  return res;
}
