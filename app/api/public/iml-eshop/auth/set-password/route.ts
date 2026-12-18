import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  applyPortalSessionCookie,
  createPortalSessionCookie,
  hashPortalPassword,
  hashPortalPasswordToken,
  IML_PORTAL_MIN_PASSWORD_LENGTH,
  maskPortalEmail,
  portalRateLimit,
} from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token")?.trim() ?? "";
  if (!token) {
    return NextResponse.json({ error: "Chybí token" }, { status: 400 });
  }

  const row = await prisma.iml_portal_password_tokens.findUnique({
    where: { token_hash: hashPortalPasswordToken(token) },
    include: {
      iml_portal_users: {
        select: { id: true, email: true, is_active: true, name: true },
      },
    },
  });

  if (!row || row.used_at || row.expires_at.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "Odkaz je neplatný nebo vypršel" },
      { status: 400 }
    );
  }
  if (!row.iml_portal_users.is_active) {
    return NextResponse.json({ error: "Účet je deaktivovaný" }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    email_masked: maskPortalEmail(row.iml_portal_users.email),
    name: row.iml_portal_users.name,
  });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!portalRateLimit(`setpw:${ip}`, 20, 15 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Příliš mnoho pokusů. Zkuste to později." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    token?: string;
    password?: string;
  };
  const token = String(body.token ?? "").trim();
  const password = String(body.password ?? "");
  if (!token) {
    return NextResponse.json({ error: "Chybí token" }, { status: 400 });
  }
  if (password.length < IML_PORTAL_MIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      {
        error: `Heslo musí mít alespoň ${IML_PORTAL_MIN_PASSWORD_LENGTH} znaků`,
        field: "password",
      },
      { status: 400 }
    );
  }

  const row = await prisma.iml_portal_password_tokens.findUnique({
    where: { token_hash: hashPortalPasswordToken(token) },
    include: {
      iml_portal_users: {
        select: {
          id: true,
          email: true,
          customer_id: true,
          is_active: true,
          name: true,
        },
      },
    },
  });

  if (!row || row.used_at || row.expires_at.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "Odkaz je neplatný nebo vypršel" },
      { status: 400 }
    );
  }
  if (!row.iml_portal_users.is_active) {
    return NextResponse.json({ error: "Účet je deaktivovaný" }, { status: 403 });
  }

  const passwordHash = await hashPortalPassword(password);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.iml_portal_users.update({
      where: { id: row.portal_user_id },
      data: {
        password_hash: passwordHash,
        password_set_at: now,
        last_login_at: now,
      },
    });
    await tx.iml_portal_password_tokens.update({
      where: { id: row.id },
      data: { used_at: now },
    });
    await tx.iml_portal_password_tokens.updateMany({
      where: {
        portal_user_id: row.portal_user_id,
        used_at: null,
        id: { not: row.id },
      },
      data: { used_at: now },
    });
  });

  const sessionToken = await createPortalSessionCookie({
    kind: "portal",
    portalUserId: row.iml_portal_users.id,
    customerId: row.iml_portal_users.customer_id,
    email: row.iml_portal_users.email,
    staffPreview: false,
  });
  const res = NextResponse.json({
    ok: true,
    user: {
      id: row.iml_portal_users.id,
      email: row.iml_portal_users.email,
      name: row.iml_portal_users.name,
      customer_id: row.iml_portal_users.customer_id,
    },
  });
  applyPortalSessionCookie(res, sessionToken);
  return res;
}
