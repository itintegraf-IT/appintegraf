import { prisma } from "@/lib/db";
import { sendImlEshopInquiryConfirmationEmail } from "@/lib/email";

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
 * Potvrzení poptávky e-mailem odesílateli (bez PDF).
 * Best-effort — nesmí shodit vytvoření poptávky.
 */
export async function notifyPortalInquiryConfirmation(
  inquiryId: number
): Promise<void> {
  try {
    const inquiry = await prisma.iml_inquiries.findUnique({
      where: { id: inquiryId },
      select: {
        id: true,
        inquiry_number: true,
        notes: true,
        custom_data: true,
        iml_customers: { select: { name: true } },
        iml_inquiry_items: {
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
    if (!inquiry) return;

    const custom =
      inquiry.custom_data && typeof inquiry.custom_data === "object"
        ? (inquiry.custom_data as Record<string, unknown>)
        : {};
    const portalUserId = Number(custom.portal_user_id);
    if (!Number.isFinite(portalUserId) || portalUserId <= 0) return;

    const portalUser = await prisma.iml_portal_users.findUnique({
      where: { id: portalUserId },
      select: { email: true, name: true },
    });
    if (!portalUser?.email?.trim()) return;

    const preferredShippingId = Number(custom.preferred_shipping_address_id);
    let shippingLabel: string | null = null;
    if (Number.isFinite(preferredShippingId) && preferredShippingId > 0) {
      const addr = await prisma.iml_customer_shipping_addresses.findUnique({
        where: { id: preferredShippingId },
        select: {
          label: true,
          recipient: true,
          street: true,
          city: true,
          postal_code: true,
          country: true,
        },
      });
      if (addr) {
        shippingLabel = [
          addr.label,
          addr.recipient,
          addr.street,
          [addr.postal_code, addr.city].filter(Boolean).join(" "),
          addr.country,
        ]
          .filter(Boolean)
          .join(", ");
      }
    }

    const items = inquiry.iml_inquiry_items.map((it) => {
      const code = it.iml_products?.ig_code || "";
      const label =
        it.iml_products?.client_name || it.iml_products?.ig_short_name || "";
      return {
        code,
        label,
        quantity: it.quantity,
        unitPrice: moneyNum(it.unit_price),
        subtotal: moneyNum(it.subtotal),
      };
    });

    const allPriced =
      items.length > 0 && items.every((it) => it.subtotal != null);
    const total = allPriced
      ? items.reduce((s, it) => s + (it.subtotal as number), 0)
      : null;

    const itemsSummary = items.map((it) => {
      const name = [it.code, it.label].filter(Boolean).join(" · ") || "produkt";
      const unit =
        it.unitPrice != null ? ` @ ${it.unitPrice.toFixed(2)} Kč` : "";
      const sub =
        it.subtotal != null ? ` = ${it.subtotal.toFixed(2)} Kč` : "";
      return `${name}: ${it.quantity} ks${unit}${sub}`;
    });

    const ordererName = portalUser.name?.trim() || portalUser.email.trim();

    await sendImlEshopInquiryConfirmationEmail({
      toEmail: portalUser.email.trim(),
      toName: ordererName,
      inquiryId: inquiry.id,
      inquiryNumber: inquiry.inquiry_number,
      customerName: inquiry.iml_customers.name,
      itemsQty: items.reduce((s, it) => s + it.quantity, 0),
      itemsSummary,
      totalLabel: formatMoney(total),
      shippingLabel,
      notes: inquiry.notes,
    });
  } catch (e) {
    console.error("notifyPortalInquiryConfirmation", e);
  }
}
