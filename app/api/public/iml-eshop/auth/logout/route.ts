import { NextResponse } from "next/server";
import { clearPortalSessionCookie } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  clearPortalSessionCookie(res);
  return res;
}
