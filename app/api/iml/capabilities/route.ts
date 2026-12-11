import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { hasModuleAccess } from "@/lib/auth-utils";
import { hasImlOrderUnlock, hasImlSupervisorOverride } from "@/lib/iml-permissions";

/** Klient používá pro Smart UI objednávky (override neaktivních produktů, zámek). */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }

  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "read"))) {
    return NextResponse.json({ error: "Nemáte oprávnění k modulu IML" }, { status: 403 });
  }

  const supervisor_override = await hasImlSupervisorOverride(userId);
  const unlock_released_orders = await hasImlOrderUnlock(userId);
  const can_write = await hasModuleAccess(userId, "iml", "write");
  return NextResponse.json({ supervisor_override, unlock_released_orders, can_write });
}
