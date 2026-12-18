import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Store } from "lucide-react";
import { auth } from "@/auth";
import { hasModuleAccess } from "@/lib/auth-utils";
import { hasImlEshopAdmin } from "@/lib/iml-permissions";
import { prisma } from "@/lib/db";
import {
  ImlEshopOverviewClient,
  type EshopCustomerRow,
} from "./_components/ImlEshopOverviewClient";

export default async function ImlEshopPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const userId = parseInt(session.user.id, 10);
  const canRead = await hasModuleAccess(userId, "iml", "read");
  if (!canRead || !(await hasImlEshopAdmin(userId))) {
    redirect("/iml");
  }

  const rows = await prisma.iml_customers.findMany({
    where: { iml_portal_users: { some: {} } },
    select: {
      id: true,
      name: true,
      unit_type: true,
      city: true,
      iml_portal_users: {
        select: { id: true, last_login_at: true },
      },
    },
    orderBy: { name: "asc" },
  });

  const customers: EshopCustomerRow[] = rows.map((c) => {
    let last: Date | null = null;
    for (const u of c.iml_portal_users) {
      if (!u.last_login_at) continue;
      if (!last || u.last_login_at > last) last = u.last_login_at;
    }
    return {
      id: c.id,
      name: c.name,
      unit_type: c.unit_type,
      city: c.city,
      portal_users_count: c.iml_portal_users.length,
      last_login_at: last ? last.toISOString() : null,
    };
  });

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
            <Store className="h-7 w-7 text-red-600" />
            E-shop IML
          </h1>
          <p className="mt-1 text-gray-600">
            Přehled zákazníků s portálovým přístupem a read-only náhled e-shopu
          </p>
        </div>
        <Link
          href="/iml"
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Přehled IML
        </Link>
      </div>

      <ImlEshopOverviewClient customers={customers} />
    </>
  );
}
