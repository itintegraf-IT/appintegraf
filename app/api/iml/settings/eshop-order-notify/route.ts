import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getUsersWithModuleAccess, hasModuleAccess } from "@/lib/auth-utils";
import {
  getEshopOrderNotifyUserIds,
  setEshopOrderNotifyUserIds,
} from "@/lib/iml/eshop-order-notify-recipients";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const [ids, imlUsers] = await Promise.all([
    getEshopOrderNotifyUserIds(),
    getUsersWithModuleAccess("iml", "read"),
  ]);

  const candidateIds = imlUsers.map((u) => u.id);
  const allRelevantIds = [...new Set([...ids, ...candidateIds])];
  const userRows =
    allRelevantIds.length === 0
      ? []
      : await prisma.users.findMany({
          where: { id: { in: allRelevantIds } },
          select: { id: true, first_name: true, last_name: true, email: true },
          orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
        });
  const byId = new Map(userRows.map((u) => [u.id, u]));

  return NextResponse.json({
    user_ids: ids,
    users: ids.map((id) => byId.get(id)).filter(Boolean),
    candidates: candidateIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .sort((a, b) => {
        const la = `${a!.last_name} ${a!.first_name}`;
        const lb = `${b!.last_name} ${b!.first_name}`;
        return la.localeCompare(lb, "cs");
      }),
  });
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const actorId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(actorId, "iml", "admin"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const raw = Array.isArray(body.user_ids) ? body.user_ids : null;
  if (!raw) {
    return NextResponse.json({ error: "Očekáváno pole user_ids" }, { status: 400 });
  }

  const ids = raw
    .map((v: unknown) => (typeof v === "number" ? v : parseInt(String(v), 10)))
    .filter((n: number) => Number.isFinite(n) && n > 0);

  if (ids.length > 0) {
    const existing = await prisma.users.findMany({
      where: { id: { in: ids }, OR: [{ is_active: true }, { is_active: null }] },
      select: { id: true },
    });
    const valid = new Set(existing.map((u) => u.id));
    const invalid = ids.filter((id: number) => !valid.has(id));
    if (invalid.length > 0) {
      return NextResponse.json(
        { error: `Neplatní nebo neaktivní uživatelé: ${invalid.join(", ")}` },
        { status: 400 }
      );
    }
  }

  const saved = await setEshopOrderNotifyUserIds(ids, actorId);
  return NextResponse.json({ user_ids: saved });
}
