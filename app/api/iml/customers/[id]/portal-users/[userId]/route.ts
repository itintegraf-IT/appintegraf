import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { normalizePortalEmail } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

async function loadScopedUser(customerId: number, portalUserId: number) {
  return prisma.iml_portal_users.findFirst({
    where: { id: portalUserId, customer_id: customerId },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; userId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const actorId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(actorId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const { id, userId } = await params;
  const customerId = parseInt(id, 10);
  const portalUserId = parseInt(userId, 10);
  if (!Number.isFinite(customerId) || !Number.isFinite(portalUserId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const existing = await loadScopedUser(customerId, portalUserId);
  if (!existing) {
    return NextResponse.json({ error: "Účet nenalezen" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    name?: string | null;
    email?: string;
    is_active?: boolean;
  };

  const data: {
    name?: string | null;
    email?: string;
    is_active?: boolean;
  } = {};

  if (body.name !== undefined) {
    data.name = String(body.name ?? "").trim().slice(0, 255) || null;
  }
  if (typeof body.is_active === "boolean") {
    data.is_active = body.is_active;
  }
  if (body.email !== undefined) {
    const email = normalizePortalEmail(String(body.email));
    if (!email.includes("@")) {
      return NextResponse.json({ error: "Zadejte platný e-mail" }, { status: 400 });
    }
    if (email !== existing.email) {
      const clash = await prisma.iml_portal_users.findUnique({
        where: { email },
        select: { id: true },
      });
      if (clash) {
        return NextResponse.json(
          { error: "Účet s tímto e-mailem už existuje" },
          { status: 409 }
        );
      }
      data.email = email;
    }
  }

  const updated = await prisma.iml_portal_users.update({
    where: { id: portalUserId },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      is_active: true,
      password_set_at: true,
      last_login_at: true,
    },
  });

  return NextResponse.json({
    success: true,
    user: {
      ...updated,
      status: !updated.is_active
        ? "inactive"
        : updated.password_set_at
          ? "active"
          : "pending_password",
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; userId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const actorId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(actorId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const { id, userId } = await params;
  const customerId = parseInt(id, 10);
  const portalUserId = parseInt(userId, 10);
  if (!Number.isFinite(customerId) || !Number.isFinite(portalUserId)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const existing = await loadScopedUser(customerId, portalUserId);
  if (!existing) {
    return NextResponse.json({ error: "Účet nenalezen" }, { status: 404 });
  }

  // Hard delete — tokens cascade; e-mail se uvolní pro nový účet.
  // Objednávky zůstávají (portal_user_id jen v custom_data JSON).
  await prisma.iml_portal_users.delete({
    where: { id: portalUserId },
  });

  return NextResponse.json({ success: true, deleted: true });
}
