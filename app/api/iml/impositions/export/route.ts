import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasModuleAccess } from "@/lib/auth-utils";
import { escapeCsv, buildCsvResponse } from "@/lib/iml-export";
import { IMPOSITION_INCLUDE } from "@/lib/iml/imposition-shapes";
import {
  IMPOSITION_EXPORT_HEADERS,
  mapImpositionsToExportRows,
} from "@/lib/iml/imposition-export";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await hasModuleAccess(userId, "iml", "admin"))) {
    return NextResponse.json(
      { error: "Export montáží mohou jen administrátoři modulu IML" },
      { status: 403 }
    );
  }

  const format = new URL(req.url).searchParams.get("format") || "csv";

  const impositions = await prisma.iml_imposition_catalog.findMany({
    include: IMPOSITION_INCLUDE,
    orderBy: [{ imposition_code: "asc" }],
  });

  const rows = mapImpositionsToExportRows(impositions);

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows, {
      header: [...IMPOSITION_EXPORT_HEADERS],
    });
    XLSX.utils.book_append_sheet(wb, ws, "Montáže");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buf, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="iml-montaze.xlsx"',
      },
    });
  }

  const header = IMPOSITION_EXPORT_HEADERS.join(";");
  const csvBody = rows
    .map((r) =>
      IMPOSITION_EXPORT_HEADERS.map((key) => {
        const v = r[key];
        if (typeof v === "boolean") return v ? "1" : "0";
        return escapeCsv(v);
      }).join(";")
    )
    .join("\n");

  return buildCsvResponse(`${header}\n${csvBody}`, "iml-montaze.csv");
}
