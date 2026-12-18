import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const IML_PORTAL_COOKIE = "iml_portal_session";
/** Výchozí / min / max platnost odkazu na nastavení hesla (hodiny). */
export const IML_PORTAL_PASSWORD_TTL_HOURS_DEFAULT = 48;
export const IML_PORTAL_PASSWORD_TTL_HOURS_MIN = 1;
export const IML_PORTAL_PASSWORD_TTL_HOURS_MAX = 720; // 30 dní
export const IML_PORTAL_SESSION_DAYS = 14;
export const IML_PORTAL_MIN_PASSWORD_LENGTH = 8;

export function clampPortalPasswordExpiresHours(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return IML_PORTAL_PASSWORD_TTL_HOURS_DEFAULT;
  return Math.min(
    IML_PORTAL_PASSWORD_TTL_HOURS_MAX,
    Math.max(IML_PORTAL_PASSWORD_TTL_HOURS_MIN, Math.round(n))
  );
}

const SESSION_PURPOSE = "iml_portal_session";
const STAFF_PREVIEW_PURPOSE = "iml_portal_staff_preview";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET není nastaven");
  }
  return new TextEncoder().encode(secret);
}

/** Běžný zákaznický portál. */
export type PortalCustomerSession = {
  kind: "portal";
  portalUserId: number;
  customerId: number;
  email: string;
  staffPreview: false;
};

/** Read-only náhled správce e-shopu (IML staff). */
export type PortalStaffPreviewSession = {
  kind: "staff_preview";
  /** Syntetické ID pro košík / UI (záporné staffUserId). */
  portalUserId: number;
  customerId: number;
  email: string;
  staffUserId: number;
  staffPreview: true;
};

export type PortalSession = PortalCustomerSession | PortalStaffPreviewSession;

export function isPortalStaffPreview(
  session: PortalSession | null | undefined
): session is PortalStaffPreviewSession {
  return session?.kind === "staff_preview" || session?.staffPreview === true;
}

export function normalizePortalEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function hashPortalPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPortalPassword(
  password: string,
  passwordHash: string | null | undefined
): Promise<boolean> {
  if (!passwordHash) return false;
  return bcrypt.compare(password, passwordHash);
}

export function hashPortalPasswordToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function createPortalPasswordRawToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function signPortalSession(session: PortalCustomerSession): Promise<string> {
  return new SignJWT({
    purpose: SESSION_PURPOSE,
    portalUserId: session.portalUserId,
    customerId: session.customerId,
    email: session.email,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${IML_PORTAL_SESSION_DAYS}d`)
    .sign(getSecretKey());
}

export async function signPortalStaffPreviewSession(params: {
  staffUserId: number;
  customerId: number;
  email: string;
}): Promise<string> {
  return new SignJWT({
    purpose: STAFF_PREVIEW_PURPOSE,
    staffUserId: params.staffUserId,
    customerId: params.customerId,
    email: params.email,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${IML_PORTAL_SESSION_DAYS}d`)
    .sign(getSecretKey());
}

export async function verifyPortalSessionToken(
  token: string
): Promise<PortalSession | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    const purpose = payload.purpose;
    const customerId = Number(payload.customerId);
    const email = typeof payload.email === "string" ? payload.email : "";

    if (purpose === STAFF_PREVIEW_PURPOSE) {
      const staffUserId = Number(payload.staffUserId);
      if (!Number.isFinite(staffUserId) || staffUserId <= 0) return null;
      if (!Number.isFinite(customerId) || customerId <= 0 || !email) return null;
      return {
        kind: "staff_preview",
        portalUserId: -staffUserId,
        customerId,
        email,
        staffUserId,
        staffPreview: true,
      };
    }

    if (purpose !== SESSION_PURPOSE) return null;
    const portalUserId = Number(payload.portalUserId);
    if (!Number.isFinite(portalUserId) || !Number.isFinite(customerId) || !email) {
      return null;
    }
    return {
      kind: "portal",
      portalUserId,
      customerId,
      email,
      staffPreview: false,
    };
  } catch {
    return null;
  }
}

/**
 * Secure cookie jen při HTTPS. Test server (NODE_ENV=production + http://IP:3011)
 * by jinak cookie nastavil a prohlížeč ji přes HTTP neposlal → okamžitý návrat na login.
 */
function portalCookieSecure(): boolean {
  const base =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    "";
  if (base) return /^https:\/\//i.test(base);
  return process.env.NODE_ENV === "production";
}

export function portalSessionCookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    secure: portalCookieSecure(),
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSec,
  };
}

export async function createPortalSessionCookie(
  session: PortalCustomerSession
): Promise<string> {
  return signPortalSession(session);
}

export function applyPortalSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(
    IML_PORTAL_COOKIE,
    token,
    portalSessionCookieOptions(IML_PORTAL_SESSION_DAYS * 24 * 60 * 60)
  );
}

export function clearPortalSessionCookie(res: NextResponse): void {
  res.cookies.set(IML_PORTAL_COOKIE, "", {
    ...portalSessionCookieOptions(0),
    maxAge: 0,
  });
}

export async function getPortalSession(): Promise<PortalSession | null> {
  const jar = await cookies();
  const raw = jar.get(IML_PORTAL_COOKIE)?.value;
  if (!raw) return null;
  const session = await verifyPortalSessionToken(raw);
  if (!session) return null;

  if (session.kind === "staff_preview") {
    const customer = await prisma.iml_customers.findUnique({
      where: { id: session.customerId },
      select: { id: true },
    });
    if (!customer) return null;
    return session;
  }

  const user = await prisma.iml_portal_users.findUnique({
    where: { id: session.portalUserId },
    select: {
      id: true,
      customer_id: true,
      email: true,
      is_active: true,
      password_hash: true,
      password_set_at: true,
    },
  });
  if (!user?.is_active || !user.password_hash || !user.password_set_at) return null;
  if (user.customer_id !== session.customerId) return null;

  return {
    kind: "portal",
    portalUserId: user.id,
    customerId: user.customer_id,
    email: user.email,
    staffPreview: false,
  };
}

export async function requirePortalSession(): Promise<
  { ok: true; session: PortalSession } | { ok: false; status: 401; error: string }
> {
  const session = await getPortalSession();
  if (!session) {
    return { ok: false, status: 401, error: "Neautorizováno" };
  }
  return { ok: true, session };
}

/** Mutace (objednávka, poptávka, storno) — staff preview zakázán. */
export function denyIfStaffPreview(
  session: PortalSession
): { ok: false; status: 403; error: string } | { ok: true } {
  if (isPortalStaffPreview(session)) {
    return {
      ok: false,
      status: 403,
      error: "V náhledu správce e-shopu nelze odesílat ani stornovat objednávky.",
    };
  }
  return { ok: true };
}

/** Jednoduchý in-memory rate limit (per process). */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function portalRateLimit(
  key: string,
  limit: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const row = rateBuckets.get(key);
  if (!row || row.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (row.count >= limit) return false;
  row.count += 1;
  return true;
}

export async function issuePortalPasswordToken(params: {
  portalUserId: number;
  createdBy: number | null;
  expiresHours?: number;
}): Promise<{ rawToken: string; expiresAt: Date }> {
  const hours = clampPortalPasswordExpiresHours(params.expiresHours);
  const rawToken = createPortalPasswordRawToken();
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.iml_portal_password_tokens.updateMany({
      where: {
        portal_user_id: params.portalUserId,
        used_at: null,
      },
      data: { used_at: new Date() },
    });
    await tx.iml_portal_password_tokens.create({
      data: {
        portal_user_id: params.portalUserId,
        token_hash: hashPortalPasswordToken(rawToken),
        expires_at: expiresAt,
        created_by: params.createdBy,
      },
    });
  });

  return { rawToken, expiresAt };
}

export function portalSetPasswordUrl(rawToken: string, baseUrl: string): string {
  const base = baseUrl.replace(/\/$/, "");
  return `${base}/public/iml-eshop/set-password?token=${encodeURIComponent(rawToken)}`;
}

export function maskPortalEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain || !local) return "***";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}
