import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeImlOrderStatus } from "@/lib/iml-constants";

export function canPortalCancelOrder(status: string | null | undefined): boolean {
  return normalizeImlOrderStatus(status) === "nová";
}

export type PortalCancelOrderResult =
  | { ok: true; id: number; status: string }
  | { ok: false; status: number; error: string };

function asJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) };
  }
  return {};
}

export async function cancelPortalOrder(input: {
  orderId: number;
  customerId: number;
  portalUserId: number;
}): Promise<PortalCancelOrderResult> {
  const order = await prisma.iml_orders.findFirst({
    where: { id: input.orderId, customer_id: input.customerId },
    select: { id: true, status: true, custom_data: true },
  });

  if (!order) {
    return { ok: false, status: 404, error: "Objednávka nenalezena" };
  }

  if (!canPortalCancelOrder(order.status)) {
    return {
      ok: false,
      status: 409,
      error:
        "Objednávku lze stornovat jen ve stavu nová. Po zahájení zpracování už storno z e-shopu není možné.",
    };
  }

  const custom = asJsonObject(order.custom_data);
  custom.cancelled_at = new Date().toISOString();
  custom.cancelled_by_portal_user_id = input.portalUserId;

  const updated = await prisma.iml_orders.update({
    where: { id: order.id },
    data: {
      status: "zrušená",
      custom_data: custom as Prisma.InputJsonValue,
    },
    select: { id: true, status: true },
  });

  return { ok: true, id: updated.id, status: updated.status };
}
