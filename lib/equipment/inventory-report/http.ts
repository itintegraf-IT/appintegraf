/**
 * Společné části rout `…/report`: kontrola dotazu `?kind=soupis|rozdily&format=pdf|xlsx`
 * a odpověď se souborem ke stažení (název jen ASCII bez diakritiky).
 */

import { NextResponse } from "next/server";
import { equipmentFileContentDisposition } from "@/lib/equipment/files";
import {
  inventoryReportFileName,
  type InventoryReportKind,
  type InventoryReportModel,
} from "@/lib/equipment/inventory-report/model";
import { renderInventoryReportPdf } from "@/lib/equipment/inventory-report/pdf";
import { renderInventoryReportXlsx } from "@/lib/equipment/inventory-report/xlsx";

export type InventoryReportFormat = "pdf" | "xlsx";

export type ReportQuery =
  | { ok: true; kind: InventoryReportKind; format: InventoryReportFormat }
  | { ok: false; error: string; field: "kind" | "format" };

export function parseReportQuery(params: URLSearchParams): ReportQuery {
  const kind = params.get("kind");
  if (kind !== "soupis" && kind !== "rozdily") {
    return { ok: false, error: "Neznámý druh dokumentu (soupis nebo rozdíly)", field: "kind" };
  }
  const format = params.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "xlsx") {
    return { ok: false, error: "Neznámý formát (PDF nebo XLSX)", field: "format" };
  }
  return { ok: true, kind, format };
}

const MIME: Record<InventoryReportFormat, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Vyrenderuje soupis do PDF / XLSX a vrátí ho ke stažení. */
export async function inventoryReportResponse(
  model: InventoryReportModel,
  format: InventoryReportFormat,
  names: { campaignName: string; categoryName: string | null }
): Promise<NextResponse> {
  const body =
    format === "pdf" ? Buffer.from(await renderInventoryReportPdf(model)) : renderInventoryReportXlsx(model);
  const fileName = inventoryReportFileName(model.kind, names.campaignName, names.categoryName, model.preview, format);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": MIME[format],
      "Content-Disposition": equipmentFileContentDisposition(fileName, "attachment"),
      "Cache-Control": "no-store",
      "X-Report-Preview": model.preview ? "1" : "0",
      "X-Report-Rows": String(model.totals.count),
    },
  });
}
