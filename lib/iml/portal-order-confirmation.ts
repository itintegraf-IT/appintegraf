import { prisma } from "@/lib/db";
import { sendImlEshopOrderConfirmationEmail } from "@/lib/email";
import { buildEshopOrderConfirmationPdf } from "@/lib/iml/eshop-order-confirmation-pdf";

function moneyNum(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatMoney(n: number | null): string | null {
  if (n == null) return null;
  return (
    new Intl.NumberFormat("cs-CZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n) + " Kč"
  );
}

/**
 * Potvrzení objednávky e-mailem objednateli (PDF příloha).
 * Best-effort — nesmí shodit vytvoření objednávky.
 */
export async function notifyPortalOrderConfirmation(
  orderId: number
): Promise<void> {
  try {
    const order = await prisma.iml_orders.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        order_number: true,
        order_date: true,
        notes: true,
        total: true,
        custom_data: true,
        shipping_snapshot_label: true,
        shipping_snapshot_recipient: true,
        shipping_snapshot_street: true,
        shipping_snapshot_city: true,
        shipping_snapshot_postal_code: true,
        shipping_snapshot_country: true,
        iml_customers: { select: { name: true } },
        iml_order_items: {
          orderBy: { id: "asc" },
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

    const custom =
      order.custom_data && typeof order.custom_data === "object"
        ? (order.custom_data as Record<string, unknown>)
        : {};
    const portalUserId = Number(custom.portal_user_id);
    if (!Number.isFinite(portalUserId) || portalUserId <= 0) return;

    const portalUser = await prisma.iml_portal_users.findUnique({
      where: { id: portalUserId },
      select: { email: true, name: true },
    });
    if (!portalUser?.email?.trim()) return;

    const total = moneyNum(order.total);
    const items = order.iml_order_items.map((it) => {
      const code = it.iml_products?.ig_code || "";
      const label =
        it.iml_products?.client_name ||
        it.iml_products?.ig_short_name ||
        "";
      return {
        code,
        label,
        quantity: it.quantity,
        unitPrice: moneyNum(it.unit_price),
        subtotal: moneyNum(it.subtotal),
      };
    });

    const shippingLines = [
      order.shipping_snapshot_label,
      order.shipping_snapshot_recipient,
      order.shipping_snapshot_street,
      [order.shipping_snapshot_postal_code, order.shipping_snapshot_city]
        .filter(Boolean)
        .join(" "),
      order.shipping_snapshot_country,
    ].filter((x): x is string => Boolean(x && String(x).trim()));

    const itemsSummary = items.map((it) => {
      const name = [it.code, it.label].filter(Boolean).join(" · ") || "produkt";
      const unit =
        it.unitPrice != null ? ` @ ${it.unitPrice.toFixed(2)} Kč` : "";
      const sub =
        it.subtotal != null ? ` = ${it.subtotal.toFixed(2)} Kč` : "";
      return `${name}: ${it.quantity} ks${unit}${sub}`;
    });

    const ordererName =
      portalUser.name?.trim() || portalUser.email.trim();
    const pdf = await buildEshopOrderConfirmationPdf({
      orderNumber: order.order_number,
      orderDate: order.order_date,
      customerName: order.iml_customers.name,
      ordererName,
      ordererEmail: portalUser.email.trim(),
      shippingLines,
      notes: order.notes,
      total,
      items,
    });

    await sendImlEshopOrderConfirmationEmail({
      toEmail: portalUser.email.trim(),
      toName: ordererName,
      orderId: order.id,
      orderNumber: order.order_number,
      customerName: order.iml_customers.name,
      itemsQty: items.reduce((s, it) => s + it.quantity, 0),
      itemsSummary,
      totalLabel: formatMoney(total),
      shippingLabel: shippingLines.join(", ") || null,
      notes: order.notes,
      pdfAttachment: {
        filename: pdf.filename,
        content: Buffer.from(pdf.bytes),
      },
    });
  } catch (e) {
    console.error("notifyPortalOrderConfirmation", e);
  }
}
