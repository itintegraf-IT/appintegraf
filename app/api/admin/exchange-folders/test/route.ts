import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/auth-utils";
import { testExchangeFolderAccess } from "@/lib/exchange-folder-settings";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await isAdmin(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { which?: string };
  const which =
    body.which === "output" ? "output" : body.which === "input" ? "input" : null;
  if (!which) {
    return NextResponse.json(
      { error: "Parametr which musí být input nebo output" },
      { status: 400 }
    );
  }

  const result = await testExchangeFolderAccess(which);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
