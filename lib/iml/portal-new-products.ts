import { prisma } from "@/lib/db";
import { resolveCatalogCustomerId } from "@/lib/iml-customer-catalog";

const NEW_PRODUCTS_LIMIT = 20;

export type PortalNewProduct = {
  id: number;
  ig_code: string | null;
  client_name: string | null;
  ig_short_name: string | null;
  created_at: Date;
};

export async function listPortalNewProducts(input: {
  portalUserId: number;
  customerId: number;
}): Promise<{
  products: PortalNewProduct[];
  seen_at: string | null;
  initialized: boolean;
}> {
  const user = await prisma.iml_portal_users.findFirst({
    where: { id: input.portalUserId, customer_id: input.customerId },
    select: { id: true, products_seen_at: true },
  });
  if (!user) {
    return { products: [], seen_at: null, initialized: false };
  }

  if (user.products_seen_at == null) {
    const now = new Date();
    await prisma.iml_portal_users.update({
      where: { id: user.id },
      data: { products_seen_at: now },
    });
    return {
      products: [],
      seen_at: now.toISOString(),
      initialized: true,
    };
  }

  const catalogCustomerId = await resolveCatalogCustomerId(input.customerId);
  const products = await prisma.iml_products.findMany({
    where: {
      customer_id: catalogCustomerId,
      archived_at: null,
      item_status: "aktivní",
      catalog_listed_at: { gt: user.products_seen_at },
    },
    orderBy: [{ catalog_listed_at: "desc" }, { id: "desc" }],
    take: NEW_PRODUCTS_LIMIT,
    select: {
      id: true,
      ig_code: true,
      client_name: true,
      ig_short_name: true,
      created_at: true,
      catalog_listed_at: true,
    },
  });

  return {
    products: products.map((p) => ({
      id: p.id,
      ig_code: p.ig_code,
      client_name: p.client_name,
      ig_short_name: p.ig_short_name,
      created_at: p.catalog_listed_at ?? p.created_at,
    })),
    seen_at: user.products_seen_at.toISOString(),
    initialized: false,
  };
}

export async function ackPortalNewProducts(input: {
  portalUserId: number;
  customerId: number;
}): Promise<{ ok: true; seen_at: string } | { ok: false; status: number; error: string }> {
  const user = await prisma.iml_portal_users.findFirst({
    where: { id: input.portalUserId, customer_id: input.customerId },
    select: { id: true },
  });
  if (!user) {
    return { ok: false, status: 404, error: "Účet nenalezen" };
  }

  const now = new Date();
  await prisma.iml_portal_users.update({
    where: { id: user.id },
    data: { products_seen_at: now },
  });

  return { ok: true, seen_at: now.toISOString() };
}
