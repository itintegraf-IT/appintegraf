import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { sendImlPortalInviteEmail } from "@/lib/email";
import {
  clampPortalPasswordExpiresHours,
  issuePortalPasswordToken,
  normalizePortalEmail,
  portalSetPasswordUrl,
} from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

function getBaseUrl(req: NextRequest): string {
  const explicit =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  return req.nextUrl.origin;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "read"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const customerId = parseInt((await params).id, 10);
  if (!Number.isFinite(customerId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const users = await prisma.iml_portal_users.findMany({
    where: { customer_id: customerId },
    orderBy: [{ email: "asc" }],
    select: {
      id: true,
      email: true,
      name: true,
      is_active: true,
      password_set_at: true,
      last_login_at: true,
      created_at: true,
    },
  });

  return NextResponse.json({
    users: users.map((u) => ({
      ...u,
      status: !u.is_active
        ? "inactive"
        : u.password_set_at
          ? "active"
          : "pending_password",
    })),
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const actorId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(actorId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const customerId = parseInt((await params).id, 10);
  if (!Number.isFinite(customerId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const customer = await prisma.iml_customers.findUnique({
    where: { id: customerId },
    select: { id: true, name: true },
  });
  if (!customer) {
    return NextResponse.json({ error: "Zákazník nenalezen" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    name?: string;
    expires_hours?: number;
    send_email?: boolean;
  };
  const email = normalizePortalEmail(String(body.email ?? ""));
  const name = String(body.name ?? "").trim().slice(0, 255) || null;
  const expiresHours = clampPortalPasswordExpiresHours(body.expires_hours);
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "Zadejte platný e-mail" }, { status: 400 });
  }

  const existing = await prisma.iml_portal_users.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "Účet s tímto e-mailem už existuje" },
      { status: 409 }
    );
  }

  const user = await prisma.iml_portal_users.create({
    data: {
      customer_id: customerId,
      email,
      name,
      is_active: true,
      created_by: actorId,
    },
  });

  const { rawToken, expiresAt } = await issuePortalPasswordToken({
    portalUserId: user.id,
    createdBy: actorId,
    expiresHours,
  });
  const setPasswordUrl = portalSetPasswordUrl(rawToken, getBaseUrl(req));

  let emailed: boolean | null = null;
  let emailError: string | undefined;
  if (body.send_email === true) {
    const sendRes = await sendImlPortalInviteEmail({
      toEmail: user.email,
      toName: user.name || user.email,
      setPasswordUrl,
      expiresAt,
      customerName: customer.name,
    });
    emailed = sendRes.success;
    emailError = sendRes.error;
  }

  return NextResponse.json({
    success: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      is_active: user.is_active,
      status: "pending_password",
    },
    set_password_url: setPasswordUrl,
    expires_at: expiresAt.toISOString(),
    expires_hours: expiresHours,
    emailed,
    email_error: emailError,
  });
}
