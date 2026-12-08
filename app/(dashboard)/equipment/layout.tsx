import { auth } from "@/auth";
import { canAdministerEquipment, canManageRegister } from "@/lib/equipment/access";
import { EquipmentModuleNav } from "./_components/EquipmentModuleNav";

export default async function EquipmentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = userId > 0 ? await canAdministerEquipment(userId) : false;
  const canManage = userId > 0 ? await canManageRegister(userId) : false;

  return (
    <>
      <EquipmentModuleNav canAdmin={canAdmin} canManageRegister={canManage} />
      {children}
    </>
  );
}
