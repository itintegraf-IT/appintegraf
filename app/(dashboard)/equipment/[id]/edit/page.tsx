import { auth } from "@/auth";
import { canManageRegister } from "@/lib/equipment/access";
import { EditEquipmentForm } from "./EditEquipmentForm";

/**
 * Úprava položky. Účetní údaje (datum zařazení, středisko, účet) vidí a mění jen
 * správa evidence — server je ostatním při uložení ignoruje.
 */
export default async function EditEquipmentPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  return <EditEquipmentForm canManageRegister={await canManageRegister(userId)} />;
}
