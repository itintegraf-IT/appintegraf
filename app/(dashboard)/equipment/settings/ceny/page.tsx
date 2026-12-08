import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canAdministerEquipment } from "@/lib/equipment/access";
import PriceImportClient from "./PriceImportClient";

export default async function PriceImportPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  if (!(await canAdministerEquipment(userId))) redirect("/equipment");
  return <PriceImportClient />;
}
