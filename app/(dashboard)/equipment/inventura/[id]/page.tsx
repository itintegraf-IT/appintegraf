import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canManageRegister, canWriteEquipment } from "@/lib/equipment/access";
import { equipmentFileUrl } from "@/lib/equipment/file-url";
import { isCountedLine } from "@/lib/equipment/inventory-field";
import type { FieldViewLine } from "@/lib/equipment/inventory-field-view";
import { InventoryFieldClient } from "./InventoryFieldClient";

/**
 * Terénní obrazovka inventury skupiny (inventarizace): místnosti, sken, rozdíly, odevzdání.
 * Smí ji otevřít, kdo smí zapisovat do skupiny (zodpovědný i správa evidence).
 */
export default async function InventoryFieldPage({ params }: { params: Promise<{ id: string }> }) {
  const rawId = (await params).id;
  const id = /^\d+$/.test(rawId) ? parseInt(rawId, 10) : NaN;
  if (Number.isNaN(id) || id <= 0) notFound();

  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;

  const inventory = await prisma.equipment_inventories.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      status: true,
      method: true,
      scope_id: true,
      campaign_id: true,
      returned_note: true,
      submitted_at: true,
      approved_at: true,
      campaign: { select: { name: true } },
    },
  });
  if (!inventory) notFound();
  // Starší inventura bez inventarizace má vlastní průběh na stránce Inventura.
  if (inventory.campaign_id == null || inventory.scope_id == null) redirect("/equipment/inventura");
  const allowed =
    (await canWriteEquipment(userId, inventory.scope_id)) || (await canManageRegister(userId));
  if (!allowed) redirect("/equipment/inventura");

  const [category, lines, openSession, rooms] = await Promise.all([
    prisma.equipment_categories.findUnique({ where: { id: inventory.scope_id }, select: { name: true } }),
    prisma.equipment_inventory_lines.findMany({
      where: { inventory_id: id },
      orderBy: { id: "asc" },
      select: {
        id: true,
        line_status: true,
        found_method: true,
        expected_room_id: true,
        found_room_id: true,
        expected_qty: true,
        counted_qty: true,
        explanation: true,
        proposed_action: true,
        notes: true,
        equipment_items: {
          select: { id: true, name: true, asset_tag: true, cover_file_id: true, quantity: true, room_id: true },
        },
        expected_room: { select: { name: true } },
        found_room: { select: { name: true } },
      },
    }),
    prisma.equipment_inventory_room_sessions.findFirst({
      where: { inventory_id: id, closed_at: null },
      orderBy: { id: "desc" },
      select: { room: { select: { id: true, name: true, code: true } } },
    }),
    prisma.equipment_rooms.findMany({
      where: { is_active: true },
      select: { id: true, name: true, code: true },
      orderBy: { code: "asc" },
    }),
  ]);

  const viewLines: FieldViewLine[] = lines.map((l) => {
    const item = l.equipment_items;
    return {
      id: l.id,
      itemId: item.id,
      name: item.name,
      assetTag: item.asset_tag ?? null,
      photoUrl: item.cover_file_id != null ? equipmentFileUrl(item.id, item.cover_file_id) : null,
      status: l.line_status,
      foundMethod: l.found_method ?? null,
      expectedRoomId: l.expected_room_id,
      expectedRoomName: l.expected_room?.name ?? null,
      foundRoomId: l.found_room_id,
      foundRoomName: l.found_room?.name ?? null,
      itemRoomId: item.room_id,
      expectedQty: l.expected_qty ?? null,
      countedQty: l.counted_qty ?? null,
      isCounted: isCountedLine({ expectedQty: l.expected_qty ?? null, itemQuantity: item.quantity }),
      explanation: l.explanation ?? null,
      proposedAction: l.proposed_action ?? null,
      note: l.notes ?? null,
    };
  });

  return (
    <InventoryFieldClient
      inventory={{
        id: inventory.id,
        categoryName: category?.name ?? inventory.name,
        campaignName: inventory.campaign?.name ?? null,
        status: inventory.status,
        method: inventory.method === "document" ? "document" : "scan",
        returnedNote: inventory.returned_note ?? null,
        submittedAt: inventory.submitted_at?.toISOString() ?? null,
        approvedAt: inventory.approved_at?.toISOString() ?? null,
      }}
      lines={viewLines}
      openRoom={openSession?.room ?? null}
      rooms={rooms}
    />
  );
}
