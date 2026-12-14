import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { canAdministerEquipment } from "@/lib/equipment/access";
import { SettingsShell } from "../settings/_components/SettingsShell";

/** Import z Excelu je položka Nastavení (rozcestník i menu): stránka dostane levé menu nastavení (Task 15). */
export default async function EquipmentImportLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");
  return (
    <SettingsShell active="/equipment/import" canAdmin={canAdmin} wide>
      {children}
    </SettingsShell>
  );
}
