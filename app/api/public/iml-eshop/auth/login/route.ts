import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  applyPortalSessionCookie,
  createPortalSessionCookie,
  normalizePortalEmail,
  portalRateLimit,
  verifyPortalPassword,
} from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!portalRateLimit(`login:${ip}`, 20, 15 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Příliš mnoho pokusů. Zkuste to později." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };
  const email = normalizePortalEmail(String(body.email ?? ""));
  const password = String(body.password ?? "");
  if (!email || !password) {
    return NextResponse.json({ error: "Zadejte e-mail a heslo" }, { status: 400 });
  }

  const user = await prisma.iml_portal_users.findUnique({
    where: { email },
    select: {
      id: true,
      customer_id: true,
      email: true,
      password_hash: true,
      password_set_at: true,
      is_active: true,
      name: true,
      iml_customers: { select: { name: true } },
    },
  });

  if (!user?.is_active) {
    return NextResponse.json({ error: "Neplatný e-mail nebo heslo" }, { status: 401 });
  }
  if (!user.password_hash || !user.password_set_at) {
    return NextResponse.json(
      {
        error:
          "Heslo ještě není nastavené. Použijte odkaz, který jste dostali od Integrafu.",
      },
      { status: 403 }
    );
  }

  const ok = await verifyPortalPassword(password, user.password_hash);
  if (!ok) {
    return NextResponse.json({ error: "Neplatný e-mail nebo heslo" }, { status: 401 });
  }

  await prisma.iml_portal_users.update({
    where: { id: user.id },
    data: { last_login_at: new Date() },
  });

  const token = await createPortalSessionCookie({
    kind: "portal",
    portalUserId: user.id,
    customerId: user.customer_id,
    email: user.email,
    staffPreview: false,
  });
  const res = NextResponse.json({
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      customer_id: user.customer_id,
      customer_name: user.iml_customers.name,
    },
  });
  applyPortalSessionCookie(res, token);
  return res;
}
