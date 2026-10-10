import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { canManageRegister } from "@/lib/equipment/access";
import { AddEquipmentForm } from "./AddEquipmentForm";

/**
 * Zařazení nákupu do evidence — jen správa evidence (účtárna = Editor Majetku, správce).
 * `?room=` = předvybraná místnost.
 */
export default async function AddEquipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string | string[] }>;
}) {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  if (!(await canManageRegister(userId))) redirect("/equipment");

  const params = await searchParams;
  const room = typeof params.room === "string" && /^\d+$/.test(params.room) ? params.room : "";
  return <AddEquipmentForm initialRoomId={room} />;
}
