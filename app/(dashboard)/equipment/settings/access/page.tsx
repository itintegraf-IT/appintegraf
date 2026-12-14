import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { canAdministerEquipment } from "@/lib/equipment/access";
import AccessSettingsClient from "./AccessSettingsClient";
import { SettingsShell } from "../_components/SettingsShell";

export default async function AccessSettingsPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");
  return (
    <SettingsShell active="/equipment/settings/access" canAdmin={canAdmin}>
      <AccessSettingsClient />
    </SettingsShell>
  );
}
