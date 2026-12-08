/**
 * XLSX inventurního soupisu / protokolu rozdílů: stejné údaje a sloupce jako PDF.
 * Množství a peníze jsou číselné buňky (peníze s formátem na 2 desetinná místa), aby šly sčítat;
 * řádek bez ceny nese v buňce text „bez ocenění“.
 */

import * as XLSX from "xlsx";
import {
  reportColumns,
  reportHeaderFields,
  reportTitle,
  reportTotalsFields,
  stampLine,
} from "@/lib/equipment/inventory-report/columns";
import { PREVIEW_WATERMARK, type InventoryReportModel } from "@/lib/equipment/inventory-report/model";

const MONEY_FORMAT = "#,##0.00";

type CellValue = string | number | null;

export function renderInventoryReportXlsx(m: InventoryReportModel): Buffer {
  const columns = reportColumns(m);
  const aoa: CellValue[][] = [];
  const moneyCells: [number, number][] = [];

  aoa.push([m.preview ? `${reportTitle(m)} — ${PREVIEW_WATERMARK}` : reportTitle(m)]);
  for (const f of reportHeaderFields(m)) aoa.push([`${f.label}: ${f.value}`]);
  for (const line of [stampLine("Odevzdal", m.header.submitted), stampLine("Schválil", m.header.approved)]) {
    if (line) aoa.push([line]);
  }
  aoa.push([]);

  const headRow = aoa.length;
  aoa.push(columns.map((c) => c.title));
  m.rows.forEach((row, index) => {
    const r = aoa.length;
    aoa.push(
      columns.map((c, ci) => {
        const cell = c.cell(row, index);
        if (cell.money) moneyCells.push([r, ci]);
        return cell.v;
      })
    );
  });
  const lastDataRow = aoa.length - 1;
  if (m.rows.length === 0) {
    aoa.push([m.kind === "rozdily" ? "Bez inventarizačních rozdílů." : "Žádné položky."]);
  }

  aoa.push([]);
  // Popisek v prvním sloupci (přeteče do prázdných vedlejších), hodnota za sloupcem Název.
  const valueCol = Math.max(3, columns.findIndex((c) => c.key === "name") + 1);
  for (const t of reportTotalsFields(m)) {
    const r = aoa.length;
    const row: CellValue[] = Array(valueCol + 1).fill(null);
    row[0] = t.label;
    if (t.money != null) {
      row[valueCol] = Number(t.money);
      moneyCells.push([r, valueCol]);
    } else {
      row[valueCol] = Number(t.value);
    }
    aoa.push(row);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (const [r, c] of moneyCells) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    if (cell && cell.t === "n") cell.z = MONEY_FORMAT;
  }
  ws["!cols"] = columns.map((c) => ({ wch: c.xlsxWidth }));
  if (m.rows.length > 0) {
    ws["!autofilter"] = {
      ref: XLSX.utils.encode_range({ s: { r: headRow, c: 0 }, e: { r: lastDataRow, c: columns.length - 1 } }),
    };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, m.kind === "soupis" ? "Soupis" : "Rozdíly");
  wb.Props = { Title: `${reportTitle(m)} — ${m.header.campaignName}`, Author: m.header.entity };
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
