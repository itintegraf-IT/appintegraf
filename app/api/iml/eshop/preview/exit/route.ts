import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { clearPortalSessionCookie } from "@/lib/iml/portal-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }

  const accept = req.headers.get("accept") || "";
  const wantsHtml = accept.includes("text/html");

  if (wantsHtml) {
    const res = NextResponse.redirect(new URL("/iml/eshop", req.url));
    clearPortalSessionCookie(res);
    return res;
  }

  const res = NextResponse.json({ ok: true, redirect: "/iml/eshop" });
  clearPortalSessionCookie(res);
  return res;
}
