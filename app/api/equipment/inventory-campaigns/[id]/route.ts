import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canManageRegister } from "@/lib/equipment/access";
import { logEquipmentAudit } from "@/lib/equipment/audit";
import { campaignCloseBlocker } from "@/lib/equipment/inventory-campaign";
import { startCampaignInTx } from "@/lib/equipment/inventory-campaign-start";
import { summarizeInventoryLines } from "@/lib/equipment/inventory-rules";

async function guard(): Promise<{ userId: number } | NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canManageRegister(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }
  return { userId };
}

async function parseId(params: Promise<{ id: string }>): Promise<number | null> {
  const raw = (await params).id;
  const id = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
  return Number.isNaN(id) || id <= 0 ? null : id;
}

const personName = (u: { first_name: string; last_name: string } | null | undefined) =>
  u ? `${u.first_name} ${u.last_name}`.trim() : null;

/** Detail inventarizace s inventurami skupin a jejich souhrny (správa evidence). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard();
  if (guarded instanceof NextResponse) return guarded;
  const id = await parseId(params);
  if (id == null) return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });

  const campaign = await prisma.equipment_inventory_campaigns.findUnique({
    where: { id },
    include: { manager: { select: { first_name: true, last_name: true } } },
  });
  if (!campaign) return NextResponse.json({ error: "Nenalezeno" }, { status: 404 });

  const inventories = await prisma.equipment_inventories.findMany({
    where: { campaign_id: id },
    select: {
      id: true,
      scope_id: true,
      method: true,
      status: true,
      assigned_user: { select: { first_name: true, last_name: true } },
    },
    orderBy: { id: "asc" },
  });
  const categoryIds = inventories.map((i) => i.scope_id).filter((v): v is number => v != null);
  const [categories, lineCounts] = await Promise.all([
    prisma.equipment_categories.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } }),
    prisma.equipment_inventory_lines.groupBy({
      by: ["inventory_id", "line_status"],
      where: { inventory: { campaign_id: id } },
      _count: { _all: true },
    }),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const linesByInventory = new Map<number, { line_status: string }[]>();
  for (const row of lineCounts) {
    const list = linesByInventory.get(row.inventory_id) ?? [];
    for (let n = 0; n < row._count._all; n++) list.push({ line_status: row.line_status });
    linesByInventory.set(row.inventory_id, list);
  }

  return NextResponse.json({
    campaign: {
      id: campaign.id,
      name: campaign.name,
      asOfDate: campaign.as_of_date.toISOString().slice(0, 10),
      status: campaign.status,
      managerUserId: campaign.manager_user_id,
      managerName: personName(campaign.manager),
      startedAt: campaign.started_at,
      closedAt: campaign.closed_at,
      notes: campaign.notes,
      createdAt: campaign.created_at,
    },
    inventories: inventories.map((inv) => ({
      id: inv.id,
      categoryName: inv.scope_id != null ? (categoryName.get(inv.scope_id) ?? null) : null,
      assignedUserName: personName(inv.assigned_user),
      method: inv.method,
      status: inv.status,
      summary: summarizeInventoryLines(linesByInventory.get(inv.id) ?? []),
    })),
  });
}

/** Spuštění (`start`) a uzavření (`close`) inventarizace. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard();
  if (guarded instanceof NextResponse) return guarded;
  const { userId } = guarded;
  const id = await parseId(params);
  if (id == null) return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });

  const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
  const action = body?.action;
  if (action !== "start" && action !== "close") {
    return NextResponse.json({ error: "Neznámá akce", field: "action" }, { status: 400 });
  }

  try {
    if (action === "start") {
      const result = await prisma.$transaction(
        async (tx) => {
          const started = await startCampaignInTx(tx, id, userId);
          if (started.status === "started") {
            await logEquipmentAudit(
              {
                userId,
                action: "inventory_campaign_start",
                tableName: "equipment_inventory_campaigns",
                recordId: id,
                oldValues: { status: "draft" },
                detail: { status: "active", inventories: started.inventories, lines: started.lines },
              },
              tx
            );
          }
          return started;
        },
        { maxWait: 5000, timeout: 120000 }
      );

      switch (result.status) {
        case "not_found":
          return NextResponse.json({ error: "Inventarizace neexistuje." }, { status: 404 });
        case "not_draft":
          return NextResponse.json({ error: "Spustit lze jen inventarizaci, která ještě nezačala." }, { status: 409 });
        case "other_active":
          return NextResponse.json(
            { error: "Už probíhá jiná inventarizace — nejdřív ji uzavřete.", existingId: result.existingId },
            { status: 409 }
          );
        case "blocked":
          return NextResponse.json(
            {
              error: "Inventarizaci nelze spustit — některé skupiny nemají zodpovědnou osobu.",
              blockers: result.blockers,
            },
            { status: 409 }
          );
        case "empty":
          return NextResponse.json(
            { error: "Není co inventarizovat — žádná aktivní skupina s majetkem." },
            { status: 409 }
          );
        case "legacy_in_progress":
          return NextResponse.json(
            {
              error: "Pro některou skupinu už probíhá samostatná inventura — nejdřív ji uzavřete.",
              existingId: result.existingId,
            },
            { status: 409 }
          );
        case "started":
          return NextResponse.json({ inventories: result.inventories });
      }
    }

    // close
    const closed = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM equipment_inventory_campaigns WHERE id = ${id} FOR UPDATE`;
      if (rows.length === 0) return { status: "not_found" as const };
      if (rows[0].status !== "active") return { status: "not_active" as const };

      const inventories = await tx.equipment_inventories.findMany({
        where: { campaign_id: id },
        select: { status: true },
      });
      const blocker = campaignCloseBlocker(inventories.map((i) => i.status));
      if (blocker) return { status: "blocked" as const, error: blocker };

      const now = new Date();
      await tx.equipment_inventory_campaigns.update({
        where: { id },
        data: { status: "closed", closed_at: now, updated_at: now },
      });
      await logEquipmentAudit(
        {
          userId,
          action: "inventory_campaign_close",
          tableName: "equipment_inventory_campaigns",
          recordId: id,
          oldValues: { status: "active" },
          detail: { status: "closed", inventories: inventories.length },
        },
        tx
      );
      return { status: "closed" as const };
    });

    if (closed.status === "not_found") {
      return NextResponse.json({ error: "Inventarizace neexistuje." }, { status: 404 });
    }
    if (closed.status === "not_active") {
      return NextResponse.json({ error: "Uzavřít lze jen probíhající inventarizaci." }, { status: 409 });
    }
    if (closed.status === "blocked") {
      return NextResponse.json({ error: closed.error }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(`inventory-campaigns/${id} ${action}:`, e);
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2028" || e.code === "P2034")) {
      return NextResponse.json({ error: "Server je teď vytížený. Nic se nezměnilo — zkuste to znovu." }, { status: 503 });
    }
    return NextResponse.json(
      { error: action === "start" ? "Inventarizaci se nepodařilo spustit." : "Inventarizaci se nepodařilo uzavřít." },
      { status: 500 }
    );
  }
}
