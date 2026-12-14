import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canAdministerEquipment } from "@/lib/equipment/access";
import PriceImportClient from "./PriceImportClient";
import { SettingsShell } from "../_components/SettingsShell";

export default async function PriceImportPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");
  return (
    <SettingsShell active="/equipment/settings/ceny" canAdmin={canAdmin} wide>
      <PriceImportClient />
    </SettingsShell>
  );
}
