import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { canAdministerEquipment } from "@/lib/equipment/access";
import CategoriesSettingsClient from "./CategoriesSettingsClient";
import { SettingsShell } from "../_components/SettingsShell";

export default async function CategoriesSettingsPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");
  return (
    <SettingsShell active="/equipment/settings/categories" canAdmin={canAdmin} wide>
      <CategoriesSettingsClient />
    </SettingsShell>
  );
}
