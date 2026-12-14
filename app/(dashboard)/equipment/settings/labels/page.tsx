import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { canAdministerEquipment } from "@/lib/equipment/access";
import LabelsSettingsClient from "./LabelsSettingsClient";
import { SettingsShell } from "../_components/SettingsShell";

export default async function EquipmentLabelsSettingsPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");
  return (
    <SettingsShell active="/equipment/settings/labels" canAdmin={canAdmin} wide>
      <LabelsSettingsClient />
    </SettingsShell>
  );
}
