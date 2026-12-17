import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { logImlAudit } from "@/lib/iml-audit";
import { enrichProductMaterialFields } from "@/lib/iml/product-materials";
import { parseProductKind } from "@/lib/iml/parse-product-body";
import { findConflictingProductByIgCode } from "@/lib/makety-iml-product-lookup";
import { catalogListedAtOnCreate } from "@/lib/iml/catalog-listed-at";

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        current += c;
      }
    } else if (c === delimiter) {
      result.push(current.trim());
      current = "";
    } else {
      current += c;
    }
  }
  result.push(current.trim());
  return result;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }

  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "write"))) {
    return NextResponse.json({ error: "Nemáte oprávnění importovat produkty" }, { status: 403 });
  }

  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: { first_name: true, last_name: true },
  });
  const editorName = user ? `${user.first_name} ${user.last_name}` : `user_${userId}`;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const mappingStr = formData.get("mapping") as string | null;

    if (!file?.size) {
      return NextResponse.json({ error: "Žádný soubor" }, { status: 400 });
    }

    const mapping = mappingStr ? (JSON.parse(mappingStr) as Record<string, number>) : null;
    const hasIgCode = mapping && typeof mapping.ig_code === "number";
    const hasClientName = mapping && typeof mapping.client_name === "number";
    const hasIgShortName = mapping && typeof mapping.ig_short_name === "number";
    if (!mapping || (!hasIgCode && !hasClientName && !hasIgShortName)) {
      return NextResponse.json({ error: "Mapování musí obsahovat alespoň pole ig_code, client_name nebo ig_short_name" }, { status: 400 });
    }

    let dataRows: string[][];
    const ext = file.name.toLowerCase();
    if (ext.endsWith(".xlsx") || ext.endsWith(".xls")) {
      const buf = Buffer.from(await file.arrayBuffer());
      const wb = XLSX.read(buf, { type: "buffer" });
      const firstSheet = wb.SheetNames[0];
      const ws = wb.Sheets[firstSheet];
      const data = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" });
      dataRows = (data as string[][]).slice(1).filter((r: string[]) => r.some((c: unknown) => c != null && String(c).trim()));
    } else {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        return NextResponse.json({ error: "CSV je prázdné nebo nemá data" }, { status: 400 });
      }
      const delimiter = lines[0].includes(";") ? ";" : ",";
      dataRows = lines.slice(1).map((l: string) => parseCsvLine(l, delimiter));
    }

    if (dataRows.length === 0) {
      return NextResponse.json({ error: "Soubor nemá žádná data k importu" }, { status: 400 });
    }

    const customers = await prisma.iml_customers.findMany({ select: { id: true, name: true } });
    type CustomerRow = (typeof customers)[number];
    const customerByName = new Map<string, number>(
      customers.map((c: CustomerRow) => [c.name.toLowerCase(), c.id])
    );

    let imported = 0;
    const errors: string[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      const get = (field: string) => {
        const idx = mapping[field];
        return idx != null && row[idx] != null ? String(row[idx]).trim() : "";
      };

      const igCode = get("ig_code");
      const clientName = get("client_name") || get("ig_short_name");
      if (!igCode && !clientName) {
        errors.push(`Řádek ${i + 2}: Chybí ig_code nebo client_name`);
        continue;
      }

      const sku = get("sku") || null;
      if (sku) {
        const existing = await prisma.iml_products.findFirst({ where: { sku } });
        if (existing) {
          errors.push(`Řádek ${i + 2}: Produkt se SKU ${sku} již existuje`);
          continue;
        }
      }

      if (igCode) {
        const igConflict = await findConflictingProductByIgCode(igCode);
        if (igConflict) {
          errors.push(`Řádek ${i + 2}: Produkt s Kódem IG ${igCode} již existuje`);
          continue;
        }
      }

      const customerName = get("customer_name");
      let customerId: number | null = null;
      if (customerName) {
        customerId = customerByName.get(customerName.toLowerCase()) ?? null;
      }

      let materialFields: Awaited<ReturnType<typeof enrichProductMaterialFields>>;
      try {
        materialFields = await enrichProductMaterialFields({
          foil_material_id: get("foil_material_id") || undefined,
          color_material_id: get("color_material_id") || undefined,
          paper_material_id: get("paper_material_id") || undefined,
          lacquer_material_id: get("lacquer_material_id") || undefined,
          foil_type: get("foil_type") || undefined,
          color_coverage: get("color_coverage") || undefined,
        });
      } catch (e) {
        errors.push(`Řádek ${i + 2}: ${e instanceof Error ? e.message : "Neplatný materiál"}`);
        continue;
      }

      const product = await prisma.iml_products.create({
        data: {
          customer_id: customerId,
          ig_code: igCode || null,
          ig_short_name: get("ig_short_name") || null,
          client_code: get("client_code") || null,
          client_name: clientName || null,
          requester: get("requester") || null,
          label_shape_code: get("label_shape_code") || null,
          product_format: get("product_format") || null,
          format_width_mm: get("format_width_mm")
            ? parseFloat(get("format_width_mm").replace(",", ".")) || null
            : null,
          format_height_mm: get("format_height_mm")
            ? parseFloat(get("format_height_mm").replace(",", ".")) || null
            : null,
          die_cut_tool_code: get("die_cut_tool_code") || null,
          assembly_code: get("assembly_code") || null,
          positions_on_sheet: get("positions_on_sheet") ? parseInt(get("positions_on_sheet"), 10) : null,
          pieces_per_box: get("pieces_per_box") ? parseInt(get("pieces_per_box"), 10) : null,
          pieces_per_pallet: get("pieces_per_pallet") ? parseInt(get("pieces_per_pallet"), 10) : null,
          ...materialFields,
          print_note: get("print_note") || null,
          has_print_sample: get("has_print_sample").toLowerCase() === "ano" || get("has_print_sample") === "1",
          has_print_proof: get("has_print_proof").toLowerCase() === "ano" || get("has_print_proof") === "1",
          ean_code: get("ean_code") || null,
          production_notes: get("production_notes") || null,
          approval_status: get("approval_status") || null,
          approval_date: get("approval_date") && /^\d{4}-\d{2}-\d{2}$/.test(get("approval_date"))
            ? new Date(`${get("approval_date")}T00:00:00.000Z`)
            : null,
          color_count: get("color_count") ? parseInt(get("color_count"), 10) || null : null,
          print_colors_text: get("print_colors_text") || null,
          label_type: get("label_type") || null,
          product_kind: parseProductKind(get("product_kind") || null),
          item_status: get("item_status") || "neaktivní",
          sku,
          last_edited_by: editorName,
          is_active: true,
          catalog_listed_at: catalogListedAtOnCreate(
            get("item_status") || "neaktivní"
          ),
        },
      });

      await logImlAudit({
        userId,
        action: "create",
        tableName: "iml_products",
        recordId: product.id,
        newValues: { ig_code: product.ig_code, client_name: product.client_name },
      });
      imported++;
    }

    return NextResponse.json({
      success: true,
      imported,
      errors: errors.slice(0, 20),
      totalErrors: errors.length,
    });
  } catch (e) {
    console.error("IML products import error:", e);
    return NextResponse.json({ error: "Chyba při importu" }, { status: 500 });
  }
}
