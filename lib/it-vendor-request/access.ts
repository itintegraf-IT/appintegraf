import { canManageHelpdesk } from "@/lib/helpdesk/access";

/** Správa IT požadavků externích dodavatelů – admin nebo IT správce (stejně jako helpdesk). */
export async function canManageItVendorRequests(userId: number): Promise<boolean> {
  return canManageHelpdesk(userId);
}
