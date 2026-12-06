import { prisma } from "@/lib/db";
import { hasModuleAccess, isAdmin } from "@/lib/auth-utils";
import { getDepartmentMembers, isInDepartment } from "@/lib/equipment-departments";

export async function canManageHelpdesk(userId: number): Promise<boolean> {
  const admin = await isAdmin(userId);
  if (admin) return true;
  const [inIT, canWrite] = await Promise.all([
    isInDepartment(userId, "IT"),
    hasModuleAccess(userId, "equipment", "write"),
  ]);
  return inIT && canWrite;
}

export type HelpdeskAssignee = {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
};

/** Uživatelé, kterým lze přiřadit ticket – admin nebo IT správce. */
export async function getHelpdeskAssignees(): Promise<HelpdeskAssignee[]> {
  const itMembers = await getDepartmentMembers("IT");
  const itChecks = await Promise.all(
    itMembers.map(async (m) => ({ m, ok: await canManageHelpdesk(m.id) }))
  );

  const byId = new Map<number, HelpdeskAssignee>();
  for (const { m, ok } of itChecks) {
    if (ok) {
      byId.set(m.id, {
        id: m.id,
        first_name: m.first_name,
        last_name: m.last_name,
        email: m.email ?? "",
      });
    }
  }

  // Globální admini mimo oddělení IT (case-insensitive jako isAdmin)
  const [viaUserRoles, viaFallbackRole] = await Promise.all([
    prisma.user_roles.findMany({
      where: { users: { is_active: true } },
      select: {
        roles: { select: { name: true } },
        users: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
      },
    }),
    prisma.users.findMany({
      where: {
        is_active: true,
        role_id: { not: null },
        user_roles: { none: {} },
      },
      select: {
        id: true,
        first_name: true,
        last_name: true,
        email: true,
        roles: { select: { name: true } },
      },
    }),
  ]);

  for (const row of viaUserRoles) {
    if (row.roles?.name?.toLowerCase() !== "admin") continue;
    const u = row.users;
    if (!u || byId.has(u.id)) continue;
    byId.set(u.id, {
      id: u.id,
      first_name: u.first_name,
      last_name: u.last_name,
      email: u.email ?? "",
    });
  }
  for (const u of viaFallbackRole) {
    if (u.roles?.name?.toLowerCase() !== "admin") continue;
    if (byId.has(u.id)) continue;
    byId.set(u.id, {
      id: u.id,
      first_name: u.first_name,
      last_name: u.last_name,
      email: u.email ?? "",
    });
  }

  return [...byId.values()].sort((a, b) => {
    const ln = a.last_name.localeCompare(b.last_name, "cs");
    if (ln !== 0) return ln;
    return a.first_name.localeCompare(b.first_name, "cs");
  });
}
