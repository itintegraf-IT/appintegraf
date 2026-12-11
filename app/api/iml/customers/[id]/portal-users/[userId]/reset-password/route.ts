import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import {
  clampPortalPasswordExpiresHours,
  issuePortalPasswordToken,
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

export async function POST(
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

  const user = await prisma.iml_portal_users.findFirst({
    where: { id: portalUserId, customer_id: customerId },
    select: { id: true, is_active: true, email: true },
  });
  if (!user) {
    return NextResponse.json({ error: "Účet nenalezen" }, { status: 404 });
  }
  if (!user.is_active) {
    return NextResponse.json(
      { error: "Účet je deaktivovaný — nejdřív ho aktivujte" },
      { status: 400 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    expires_hours?: number;
  };
  const expiresHours = clampPortalPasswordExpiresHours(body.expires_hours);

  const { rawToken, expiresAt } = await issuePortalPasswordToken({
    portalUserId: user.id,
    createdBy: actorId,
    expiresHours,
  });

  return NextResponse.json({
    success: true,
    email: user.email,
    set_password_url: portalSetPasswordUrl(rawToken, getBaseUrl(req)),
    expires_at: expiresAt.toISOString(),
    expires_hours: expiresHours,
  });
}
