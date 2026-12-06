import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { logImlAudit } from "@/lib/iml-audit";
import {
  materialDisplayLabel,
  resolveMaterialFk,
} from "@/lib/iml/product-materials";

/**
 * Hromadné přiřazení fólie (katalog FOIL) vybraným produktům.
 * mode=fill_empty — jen produkty bez foil_material_id;
 * mode=overwrite — všechny vybrané.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    foil_material_id?: number;
    product_ids?: number[];
    mode?: string;
  };

  const foilMaterialIdRaw =
    body.foil_material_id != null ? Number(body.foil_material_id) : NaN;
  const productIds = Array.isArray(body.product_ids)
    ? [...new Set(body.product_ids.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0))]
    : [];
  const mode = body.mode === "overwrite" ? "overwrite" : "fill_empty";

  if (!Number.isFinite(foilMaterialIdRaw) || foilMaterialIdRaw < 1) {
    return NextResponse.json({ error: "Chybí foil_material_id" }, { status: 400 });
  }
  if (productIds.length === 0) {
    return NextResponse.json({ error: "Vyberte alespoň jeden produkt" }, { status: 400 });
  }
  if (productIds.length > 500) {
    return NextResponse.json({ error: "Maximálně 500 produktů najednou." }, { status: 400 });
  }

  let foilMaterialId: number;
  try {
    const resolved = await resolveMaterialFk(foilMaterialIdRaw, "FOIL");
    if (resolved == null) {
      return NextResponse.json({ error: "Neplatný materiál fólie" }, { status: 400 });
    }
    foilMaterialId = resolved;
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Neplatný materiál fólie" },
      { status: 400 }
    );
  }

  const foil_type = (await materialDisplayLabel(foilMaterialId)) ?? null;

  const existing = await prisma.iml_products.findMany({
    where: { id: { in: productIds } },
    select: { id: true, foil_material_id: true },
  });
  if (existing.length === 0) {
    return NextResponse.json({ error: "Žádné platné produkty" }, { status: 400 });
  }

  const toUpdate =
    mode === "overwrite"
      ? existing
      : existing.filter((p) => p.foil_material_id == null);
  const skipped = existing.length - toUpdate.length;
  const ids = toUpdate.map((p) => p.id);

  if (ids.length > 0) {
    await prisma.$transaction(
      ids.map((id) =>
        prisma.iml_products.update({
          where: { id },
          data: {
            foil_material_id: foilMaterialId,
            foil_type,
            foil_id: null,
          },
        })
      )
    );
  }

  await logImlAudit({
    userId,
    action: "update",
    tableName: "iml_products",
    recordId: ids[0] ?? existing[0].id,
    newValues: {
      bulk_assign_foil_material: true,
      foil_material_id: foilMaterialId,
      mode,
      product_ids: ids,
      updated: ids.length,
      skipped,
    },
  });

  return NextResponse.json({
    success: true,
    updated: ids.length,
    skipped,
    foil_material_id: foilMaterialId,
  });
}
