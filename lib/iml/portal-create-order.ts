import { prisma, type PrismaTransactionClient } from "@/lib/db";
import { resolveCatalogCustomerId } from "@/lib/iml-customer-catalog";
import { validateLineItemQuantities } from "@/lib/iml-line-item-quantity";
import {
  resolveShippingSnapshot,
  validateOrderItemsProductStatus,
} from "@/lib/iml-order-utils";
import { suggestNextOrderNumber } from "@/lib/iml/order-number";

export type PortalOrderItemInput = { product_id: number; quantity: number };

export type PortalCreateOrderInput = {
  customerId: number;
  portalUserId: number;
  shippingAddressId: number;
  notes?: string | null;
  items: PortalOrderItemInput[];
};

export type PortalCreateOrderResult =
  | { ok: true; id: number; order_number: string }
  | { ok: false; status: number; error: string; field?: string; product_id?: number };

export async function createPortalOrder(
  input: PortalCreateOrderInput
): Promise<PortalCreateOrderResult> {
  const qtyError = validateLineItemQuantities(input.items);
  if (qtyError) {
    return { ok: false, status: 400, error: qtyError, field: "items" };
  }

  if (!input.shippingAddressId || !Number.isFinite(input.shippingAddressId)) {
    return {
      ok: false,
      status: 400,
      error: "Vyberte doručovací adresu",
      field: "shipping_address_id",
    };
  }

  const itemsByProduct = new Map<number, { product_id: number; quantity: number }>();
  for (const it of input.items) {
    const productId = Number(it.product_id);
    const quantity = Math.floor(Number(it.quantity)) || 0;
    if (!productId || quantity <= 0) continue;
    const existing = itemsByProduct.get(productId);
    if (existing) existing.quantity += quantity;
    else itemsByProduct.set(productId, { product_id: productId, quantity });
  }
  const normalizedItems = Array.from(itemsByProduct.values());
  if (normalizedItems.length === 0) {
    return { ok: false, status: 400, error: "Košík je prázdný", field: "items" };
  }

  const customer = await prisma.iml_customers.findUnique({
    where: { id: input.customerId },
    select: { id: true },
  });
  if (!customer) {
    return { ok: false, status: 400, error: "Zákazník nenalezen" };
  }

  const catalogCustomerId = await resolveCatalogCustomerId(input.customerId);
  const productIds = normalizedItems.map((i) => i.product_id);
  const products = await prisma.iml_products.findMany({
    where: {
      id: { in: productIds },
      customer_id: catalogCustomerId,
      archived_at: null,
    },
    select: { id: true },
  });
  if (products.length !== productIds.length) {
    return {
      ok: false,
      status: 400,
      error: "Košík obsahuje produkt mimo váš katalog",
      field: "items",
    };
  }

  const shipping = await prisma.iml_customer_shipping_addresses.findFirst({
    where: { id: input.shippingAddressId, customer_id: input.customerId },
    select: { id: true },
  });
  if (!shipping) {
    return {
      ok: false,
      status: 400,
      error: "Doručovací adresa nepatří k vašemu účtu",
      field: "shipping_address_id",
    };
  }

  try {
    const order = await prisma.$transaction(async (tx: PrismaTransactionClient) => {
      const statusCheck = await validateOrderItemsProductStatus(
        tx,
        normalizedItems,
        false
      );
      if (!statusCheck.ok) {
        throw Object.assign(new Error("IML_ORDER_ITEM_STATUS"), {
          product_id: statusCheck.product_id,
          item_status: statusCheck.item_status,
        });
      }

      const orderNumber = await suggestNextOrderNumber("zakazka");
      const snap = await resolveShippingSnapshot(
        tx,
        input.customerId,
        input.shippingAddressId
      );

      const ord = await tx.iml_orders.create({
        data: {
          customer_id: input.customerId,
          order_number: orderNumber,
          job_number: null,
          order_date: new Date(),
          expected_ship_date: null,
          status: "nová",
          document_kind: "zakazka",
          created_by: null,
          notes: input.notes?.trim() || null,
          total: null,
          custom_data: {
            source: "eshop",
            portal_user_id: input.portalUserId,
          },
          ...snap,
        },
      });

      for (const row of normalizedItems) {
        await tx.iml_order_items.create({
          data: {
            order_id: ord.id,
            product_id: row.product_id,
            quantity: row.quantity,
            unit_price: null,
            subtotal: null,
          },
        });
      }

      return ord;
    });

    return { ok: true, id: order.id, order_number: order.order_number };
  } catch (e) {
    if (e && typeof e === "object" && (e as Error).message === "IML_ORDER_ITEM_STATUS") {
      const x = e as { product_id?: number };
      return {
        ok: false,
        status: 409,
        error: "Objednávka obsahuje neaktivní produkt. Odeberte ho z košíku.",
        field: "items",
        product_id: x.product_id,
      };
    }
    console.error("createPortalOrder error:", e);
    return { ok: false, status: 500, error: "Chyba při vytváření objednávky" };
  }
}
