import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { escapeCsv, buildCsvResponse } from "@/lib/iml-export";
import { technologieProductsInclude } from "@/lib/technologie/products";
import {
  TECHNOLOGIE_IML_EXPORT_HEADERS,
  mapTechnologieImlToExportRows,
} from "@/lib/iml/technologie-iml-export";

const exportInclude = {
  technologie_sheet_types: { select: { name: true } },
  technologie_sheet_sizes: { select: { name: true } },
  shared_machines: { select: { name: true } },
  technologie_products: technologieProductsInclude,
} as const;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "admin"))) {
    return NextResponse.json(
      { error: "Export technologií IML mohou jen administrátoři modulu IML" },
      { status: 403 }
    );
  }

  const format = new URL(req.url).searchParams.get("format") || "csv";

  const items = await prisma.technologie.findMany({
    where: { is_iml: true },
    include: exportInclude,
    orderBy: [{ code: "asc" }],
  });

  const rows = mapTechnologieImlToExportRows(items);

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows, {
      header: [...TECHNOLOGIE_IML_EXPORT_HEADERS],
    });
    XLSX.utils.book_append_sheet(wb, ws, "Technologie IML");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buf, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="iml-technologie.xlsx"',
      },
    });
  }

  const header = TECHNOLOGIE_IML_EXPORT_HEADERS.join(";");
  const csvBody = rows
    .map((r) =>
      TECHNOLOGIE_IML_EXPORT_HEADERS.map((key) => escapeCsv(r[key])).join(";")
    )
    .join("\n");

  return buildCsvResponse(`${header}\n${csvBody}`, "iml-technologie.csv");
}
