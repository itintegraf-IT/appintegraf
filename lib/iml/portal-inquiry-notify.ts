import { prisma } from "@/lib/db";
import { sendImlEshopInquiryNotifyEmail } from "@/lib/email";
import { getEshopOrderNotifyUserIds } from "@/lib/iml/eshop-order-notify-recipients";

/**
 * In-app + e-mail určeným uživatelům po nové poptávce z e-shopu.
 * Stejní příjemci jako u objednávek (`iml_eshop_order_notify_user_ids`).
 */
export async function notifyImlEshopInquiryCreated(
  inquiryId: number
): Promise<void> {
  try {
    const recipientIds = await getEshopOrderNotifyUserIds();
    if (recipientIds.length === 0) return;

    const inquiry = await prisma.iml_inquiries.findUnique({
      where: { id: inquiryId },
      select: {
        id: true,
        inquiry_number: true,
        notes: true,
        custom_data: true,
        iml_customers: { select: { name: true } },
        iml_inquiry_items: {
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
    if (!inquiry) return;

    const custom =
      inquiry.custom_data && typeof inquiry.custom_data === "object"
        ? (inquiry.custom_data as Record<string, unknown>)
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

    const preferredShippingId = Number(custom.preferred_shipping_address_id);
    let shippingLabel: string | null = null;
    if (Number.isFinite(preferredShippingId) && preferredShippingId > 0) {
      const addrById = await prisma.iml_customer_shipping_addresses.findUnique({
        where: { id: preferredShippingId },
        select: { label: true, city: true, street: true },
      });
      if (addrById) {
        shippingLabel = [addrById.label, addrById.street, addrById.city]
          .filter(Boolean)
          .join(", ");
      }
    }

    const itemsQty = inquiry.iml_inquiry_items.reduce(
      (s, it) => s + it.quantity,
      0
    );
    const customerName = inquiry.iml_customers.name;
    const itemsSummary = inquiry.iml_inquiry_items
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
              (sub != null && Number.isFinite(sub)
                ? ` = ${sub.toFixed(2)} Kč`
                : "")
            : "";
        return `${label}: ${it.quantity} ks${pricePart}`;
      })
      .slice(0, 12);

    const subtotals = inquiry.iml_inquiry_items.map((it) =>
      it.subtotal != null ? Number(it.subtotal) : null
    );
    const allPriced =
      subtotals.length > 0 && subtotals.every((t) => t != null && Number.isFinite(t));
    const totalLabel = allPriced
      ? new Intl.NumberFormat("cs-CZ", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(subtotals.reduce<number>((s, t) => s + (t as number), 0)) +
        " Kč"
      : null;

    const title = "Nová poptávka z e-shopu";
    const message = `${customerName} · ${inquiry.inquiry_number} · ${itemsQty} ks${
      totalLabel ? ` · ${totalLabel}` : ""
    }${portalLabel ? ` · ${portalLabel}` : ""}`;
    const link = `/iml/inquiries/${inquiry.id}`;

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
        type: "iml_eshop_inquiry",
      })),
    });

    for (const u of users) {
      if (!u.email?.trim()) continue;
      const toName =
        `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.email;
      await sendImlEshopInquiryNotifyEmail({
        toEmail: u.email.trim(),
        toName,
        inquiryId: inquiry.id,
        inquiryNumber: inquiry.inquiry_number,
        customerName,
        portalUserLabel: portalLabel,
        itemsQty,
        itemsSummary,
        totalLabel,
        shippingLabel,
        notes: inquiry.notes,
      });
    }
  } catch (e) {
    console.error("notifyImlEshopInquiryCreated", e);
  }
}
