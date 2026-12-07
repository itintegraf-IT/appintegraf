import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canManageRegister } from "@/lib/equipment/access";
import { logEquipmentAudit } from "@/lib/equipment/audit";

const NAME_MAX = 200;
const NOTES_MAX = 5000;

type CampaignField = "name" | "asOfDate" | "managerUserId" | "notes";
type CampaignInput = { name: string; asOfDate: Date; managerUserId: number; notes: string | null };

/** Tělo založení inventarizace; neplatné pole → česká hláška a `field`. */
function validateCampaignCreate(
  body: unknown
): { ok: true; value: CampaignInput } | { ok: false; error: string; field: CampaignField } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Vyplňte název inventarizace.", field: "name" };
  if (name.length > NAME_MAX) {
    return { ok: false, error: `Název inventarizace může mít nejvýš ${NAME_MAX} znaků.`, field: "name" };
  }

  // „YYYY-MM-DD“ → UTC půlnoc (sloupec DATE); neexistující den (30. 2.) odmítne.
  const rawDate = typeof b.asOfDate === "string" ? b.asOfDate.trim() : "";
  const asOfDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T00:00:00Z`) : null;
  if (!asOfDate || Number.isNaN(asOfDate.getTime()) || asOfDate.toISOString().slice(0, 10) !== rawDate) {
    return { ok: false, error: "Datum „k datu“ není platné.", field: "asOfDate" };
  }

  const managerUserId = Number(b.managerUserId);
  if (!Number.isInteger(managerUserId) || managerUserId <= 0) {
    return { ok: false, error: "Vyberte osobu odpovědnou za provedení inventarizace.", field: "managerUserId" };
  }

  let notes: string | null = null;
  if (b.notes != null) {
    if (typeof b.notes !== "string") return { ok: false, error: "Poznámka není platná.", field: "notes" };
    if (b.notes.length > NOTES_MAX) {
      return { ok: false, error: `Poznámka může mít nejvýš ${NOTES_MAX} znaků.`, field: "notes" };
    }
    notes = b.notes.trim() || null;
  }

  return { ok: true, value: { name, asOfDate, managerUserId, notes } };
}

const personName = (u: { first_name: string; last_name: string } | null | undefined) =>
  u ? `${u.first_name} ${u.last_name}`.trim() : null;

/** Seznam inventarizací (správa evidence). */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canManageRegister(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const rows = await prisma.equipment_inventory_campaigns.findMany({
    orderBy: { id: "desc" },
    take: 100,
    include: {
      manager: { select: { first_name: true, last_name: true } },
      _count: { select: { inventories: true } },
    },
  });
  return NextResponse.json(
    rows.map((c) => ({
      id: c.id,
      name: c.name,
      asOfDate: c.as_of_date.toISOString().slice(0, 10),
      status: c.status,
      managerUserId: c.manager_user_id,
      managerName: personName(c.manager),
      startedAt: c.started_at,
      closedAt: c.closed_at,
      inventories: c._count.inventories,
      createdAt: c.created_at,
    }))
  );
}

/** Založení inventarizace ve stavu `draft` (inventury skupin vzniknou až při spuštění). */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canManageRegister(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => ({}));
  const validated = validateCampaignCreate(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error, field: validated.field }, { status: 400 });
  }
  const { name, asOfDate, managerUserId, notes } = validated.value;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const manager = await tx.users.findFirst({
        where: { id: managerUserId, OR: [{ is_active: true }, { is_active: null }] },
        select: { id: true },
      });
      if (!manager) return { status: "no_manager" as const };

      const campaign = await tx.equipment_inventory_campaigns.create({
        data: {
          name,
          as_of_date: asOfDate,
          status: "draft",
          manager_user_id: managerUserId,
          notes,
          created_by: userId,
        },
      });
      await logEquipmentAudit(
        {
          userId,
          action: "inventory_campaign_create",
          tableName: "equipment_inventory_campaigns",
          recordId: campaign.id,
          detail: {
            name,
            asOfDate: asOfDate.toISOString().slice(0, 10),
            status: "draft",
            managerUserId,
            notes,
          },
        },
        tx
      );
      return { status: "created" as const, id: campaign.id };
    });

    if (result.status === "no_manager") {
      return NextResponse.json(
        { error: "Vybraná osoba neexistuje nebo není aktivní.", field: "managerUserId" },
        { status: 400 }
      );
    }
    return NextResponse.json({ id: result.id }, { status: 201 });
  } catch (e) {
    console.error("inventory-campaigns POST:", e);
    return NextResponse.json({ error: "Inventarizaci se nepodařilo založit." }, { status: 500 });
  }
}
