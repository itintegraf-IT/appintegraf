import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canAdministerEquipment } from "@/lib/equipment/access";
import DataPrepClient from "./DataPrepClient";
import { SettingsShell } from "../_components/SettingsShell";

export default async function DataPrepPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");
  return (
    <SettingsShell active="/equipment/settings/data-prep" canAdmin={canAdmin} wide>
      <DataPrepClient />
    </SettingsShell>
  );
}
