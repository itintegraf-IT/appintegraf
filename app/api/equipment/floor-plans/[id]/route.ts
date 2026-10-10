import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canAdministerEquipment, canReadEquipment, getAccessibleCategoryIds } from "@/lib/equipment/access";
import { logEquipmentAudit, logEquipmentAuditSafe } from "@/lib/equipment/audit";
import { parseRoomPolygon } from "@/lib/equipment/floor-plan";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canReadEquipment(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const id = parseInt((await params).id, 10);
  if (Number.isNaN(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const catFilter = await getAccessibleCategoryIds(userId);
  const itemWhere = catFilter === null ? {} : { category_id: { in: catFilter } };

  const plan = await prisma.equipment_floor_plans.findUnique({
    where: { id },
    include: {
      rooms: {
        where: { is_active: true },
        orderBy: { code: "asc" },
        include: {
          _count: { select: { equipment_items: true } },
          equipment_items: {
            where: itemWhere,
            orderBy: { name: "asc" },
            take: 80,
            select: {
              id: true,
              name: true,
              asset_tag: true,
              status: true,
              equipment_categories: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  if (!plan || !plan.is_active) {
    return NextResponse.json({ error: "Nenalezeno" }, { status: 404 });
  }

  const rooms = plan.rooms.map((r) => ({
    ...r,
    polygon: parseRoomPolygon(r.polygon_json),
    items: r.equipment_items,
  }));

  return NextResponse.json({ ...plan, rooms });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canAdministerEquipment(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const id = parseInt((await params).id, 10);
  if (Number.isNaN(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const data: {
    name?: string;
    floor_label?: string;
    building?: string | null;
    sort_order?: number;
    image_width?: number | null;
    image_height?: number | null;
    is_active?: boolean;
    updated_at: Date;
  } = { updated_at: new Date() };

  if (body.name != null) data.name = String(body.name).trim();
  if (body.floor_label != null) data.floor_label = String(body.floor_label).trim().slice(0, 40);
  if (body.building !== undefined) {
    data.building = body.building ? String(body.building).trim() : null;
  }
  if (body.sort_order !== undefined) {
    const n = parseInt(String(body.sort_order), 10);
    if (Number.isFinite(n)) data.sort_order = n;
  }
  if (body.image_width != null) {
    const w = parseInt(String(body.image_width), 10);
    data.image_width = Number.isFinite(w) ? w : null;
  }
  if (body.image_height != null) {
    const h = parseInt(String(body.image_height), 10);
    data.image_height = Number.isFinite(h) ? h : null;
  }
  if (body.is_active !== undefined) data.is_active = Boolean(body.is_active);

  try {
    const row = await prisma.equipment_floor_plans.update({ where: { id }, data });
    await logEquipmentAuditSafe({
      userId,
      action: "floor_plan_update",
      tableName: "equipment_floor_plans",
      recordId: id,
      detail: data,
    });
    return NextResponse.json(row);
  } catch {
    return NextResponse.json({ error: "Chyba při ukládání" }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canAdministerEquipment(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const id = parseInt((await params).id, 10);
  if (Number.isNaN(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const plan = await prisma.equipment_floor_plans.findUnique({ where: { id }, select: { id: true, is_active: true } });
  if (!plan) return NextResponse.json({ error: "Plánek nenalezen" }, { status: 404 });

  // Smazání by zahodilo obrysy zakreslených místností — dovolíme ho jen bez nich. Kontrola běží
  // v transakci a odpojují se jen místnosti bez obrysu, takže obrys zakreslený mezitím se neztratí.
  let blocking: { code: string; is_active: boolean | null }[] = [];
  await prisma.$transaction(
    async (tx) => {
      blocking = await tx.equipment_rooms.findMany({
        where: { floor_plan_id: id, polygon_json: { not: null } },
        select: { code: true, is_active: true },
        orderBy: { code: "asc" },
      });
      if (blocking.length > 0) return;
      const linked = await tx.equipment_rooms.findMany({
        where: { floor_plan_id: id, polygon_json: null },
        select: { id: true },
      });
      await tx.equipment_rooms.updateMany({
        where: { floor_plan_id: id, polygon_json: null },
        data: { floor_plan_id: null, updated_at: new Date() },
      });
      await tx.equipment_floor_plans.update({
        where: { id },
        data: { is_active: false, updated_at: new Date() },
      });
      await logEquipmentAudit(
        {
          userId,
          action: "floor_plan_deactivate",
          tableName: "equipment_floor_plans",
          recordId: id,
          detail: { is_active: false, unlinked_room_ids: linked.map((r) => r.id) },
          oldValues: { is_active: plan.is_active },
        },
        tx
      );
    },
    { maxWait: 5000, timeout: 20000 }
  );

  if (blocking.length > 0) {
    const shown = blocking.slice(0, 10).map((r) => (r.is_active === false ? `${r.code} (neaktivní)` : r.code));
    const more = blocking.length > shown.length ? ` a další (${blocking.length - shown.length})` : "";
    return NextResponse.json(
      {
        error: `Plánek má zakreslené místnosti: ${shown.join(", ")}${more}. Nejdřív je z plánku odeberte — jinak by se jejich obrysy ztratily.`,
      },
      { status: 409 }
    );
  }
  return NextResponse.json({ ok: true });
}
