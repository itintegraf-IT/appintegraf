import { prisma } from "@/lib/db";
import { sendImlEshopOrderNotifyEmail } from "@/lib/email";
import { getEshopOrderNotifyUserIds } from "@/lib/iml/eshop-order-notify-recipients";

/**
 * In-app + e-mail určeným uživatelům po nové objednávce z e-shopu.
 * Best-effort — selhání nesmí shodit vytvoření objednávky.
 */
export async function notifyImlEshopOrderCreated(orderId: number): Promise<void> {
  try {
    const recipientIds = await getEshopOrderNotifyUserIds();
    if (recipientIds.length === 0) return;

    const order = await prisma.iml_orders.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        order_number: true,
        notes: true,
        total: true,
        custom_data: true,
        shipping_snapshot_label: true,
        shipping_snapshot_city: true,
        iml_customers: { select: { name: true } },
        iml_order_items: {
          select: {
            quantity: true,
            unit_price: true,
            subtotal: true,
            iml_products: {
              select: {
                ig_code: true,
                client_name: true,
                ig_short_name: true,
              },
            },
          },
        },
      },
    });
    if (!order) return;

    const totalNum =
      order.total == null ? null : Number(order.total);
    const totalLabel =
      totalNum != null && Number.isFinite(totalNum)
        ? new Intl.NumberFormat("cs-CZ", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(totalNum) + " Kč"
        : null;

    const custom =
      order.custom_data && typeof order.custom_data === "object"
        ? (order.custom_data as Record<string, unknown>)
        : {};
    const portalUserId = Number(custom.portal_user_id);
    let portalLabel: string | null = null;
    if (Number.isFinite(portalUserId) && portalUserId > 0) {
      const portalUser = await prisma.iml_portal_users.findUnique({
        where: { id: portalUserId },
        select: { email: true, name: true },
      });
      if (portalUser) {
        portalLabel = portalUser.name
          ? `${portalUser.name} (${portalUser.email})`
          : portalUser.email;
      }
    }

    const itemsQty = order.iml_order_items.reduce((s, it) => s + it.quantity, 0);
    const customerName = order.iml_customers.name;
    const itemsSummary = order.iml_order_items
      .map((it) => {
        const label =
          it.iml_products?.ig_code ||
          it.iml_products?.client_name ||
          it.iml_products?.ig_short_name ||
          "produkt";
        const unit = it.unit_price != null ? Number(it.unit_price) : null;
        const sub = it.subtotal != null ? Number(it.subtotal) : null;
        const pricePart =
          unit != null && Number.isFinite(unit)
            ? ` @ ${unit.toFixed(2)} Kč` +
              (sub != null && Number.isFinite(sub) ? ` = ${sub.toFixed(2)} Kč` : "")
            : "";
        return `${label}: ${it.quantity} ks${pricePart}`;
      })
      .slice(0, 12);

    const shipping = [order.shipping_snapshot_label, order.shipping_snapshot_city]
      .filter(Boolean)
      .join(", ");

    const title = "Nová objednávka z e-shopu";
    const message = `${customerName} · ${order.order_number} · ${itemsQty} ks${
      totalLabel ? ` · ${totalLabel}` : ""
    }${portalLabel ? ` · ${portalLabel}` : ""}`;
    const link = `/iml/orders/${order.id}`;

    const users = await prisma.users.findMany({
      where: {
        id: { in: recipientIds },
        OR: [{ is_active: true }, { is_active: null }],
      },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
      },
    });
    if (users.length === 0) return;

    await prisma.notifications.createMany({
      data: users.map((u) => ({
        user_id: u.id,
        title,
        message,
        link,
        type: "iml_eshop_order",
      })),
    });

    for (const u of users) {
      if (!u.email?.trim()) continue;
      const toName =
        `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.email;
      await sendImlEshopOrderNotifyEmail({
        toEmail: u.email.trim(),
        toName,
        orderId: order.id,
        orderNumber: order.order_number,
        customerName,
        portalUserLabel: portalLabel,
        itemsQty,
        itemsSummary,
        totalLabel,
        shippingLabel: shipping || null,
        notes: order.notes,
      });
    }
  } catch (e) {
    console.error("notifyImlEshopOrderCreated", e);
  }
}
