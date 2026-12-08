/**
 * PDF inventurního soupisu / protokolu rozdílů: A4 na šířku, písmo s diakritikou
 * (`setupPdfWithFonts`), záhlaví tabulky na každé straně, součty a podpisové bloky na konci,
 * „Strana X z Y“ a u náhledu vodoznak `NÁHLED — neschváleno` přes každou stranu.
 * Tiskne se a podepisuje rukou — jméno je předvyplněné, datum a podpis prázdné.
 */

import { degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { setupPdfWithFonts } from "@/lib/vyroba/protocol/fonts";
import { fitTextToWidth, wrapTextLines } from "@/lib/equipment/label-text";
import {
  ALL_GROUPS_LABEL,
  formatReportDate,
  formatReportMoment,
  reportColumns,
  reportHeaderFields,
  reportTitle,
  reportTotalsFields,
  stampLine,
} from "@/lib/equipment/inventory-report/columns";
import { PREVIEW_WATERMARK, type InventoryReportModel } from "@/lib/equipment/inventory-report/model";

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const MARGIN_X = 28;
const MARGIN_TOP = 26;
const FOOTER_H = 26;
const CONTENT_BOTTOM = FOOTER_H + 8;
const USABLE_W = PAGE_W - 2 * MARGIN_X;

const CELL_SIZE = 7;
const CELL_LINE = 8.4;
const CELL_PAD_X = 2.5;
const CELL_PAD_Y = 2.5;
/** Nejvýš řádků textu v jedné buňce (název, vysvětlení až 500 znaků) — nic podstatného se neutne. */
const CELL_MAX_LINES = 24;

const INK = rgb(0, 0, 0);
const MUTED = rgb(0.35, 0.35, 0.35);
const RULE = rgb(0.7, 0.7, 0.7);
const HEAD_BG = rgb(0.9, 0.9, 0.9);

type Fonts = { font: PDFFont; fontBold: PDFFont };
type Cell = { lines: string[]; align: "left" | "right" };

/** Zalomí odstavce buňky do šířky; prázdná buňka = žádný řádek. */
function wrapCell(paragraphs: string[], width: number, font: PDFFont, size: number): string[] {
  const measure = (s: string) => font.widthOfTextAtSize(s, size);
  return paragraphs.flatMap((p) => wrapTextLines(p, width, CELL_MAX_LINES, measure));
}

function drawTextLine(page: PDFPage, text: string, x: number, yTop: number, size: number, font: PDFFont, color = INK) {
  if (!text) return;
  page.drawText(text, { x, y: yTop - size * 0.92, size, font, color });
}

/** Řádek tabulky výšky `height` od `yTop` dolů: text buněk, linka pod řádkem a svislé čáry. */
function drawRow(
  page: PDFPage,
  cells: Cell[],
  widths: number[],
  yTop: number,
  height: number,
  font: PDFFont,
  background?: ReturnType<typeof rgb>
) {
  if (background) {
    page.drawRectangle({ x: MARGIN_X, y: yTop - height, width: USABLE_W, height, color: background });
  }
  let x = MARGIN_X;
  cells.forEach((cell, i) => {
    const w = widths[i];
    cell.lines.forEach((line, n) => {
      const lineW = font.widthOfTextAtSize(line, CELL_SIZE);
      const lx = cell.align === "right" ? x + w - CELL_PAD_X - lineW : x + CELL_PAD_X;
      drawTextLine(page, line, lx, yTop - CELL_PAD_Y - n * CELL_LINE, CELL_SIZE, font);
    });
    x += w;
  });
  page.drawLine({
    start: { x: MARGIN_X, y: yTop - height },
    end: { x: MARGIN_X + USABLE_W, y: yTop - height },
    thickness: 0.4,
    color: RULE,
  });
  let vx = MARGIN_X;
  for (let i = 0; i <= widths.length; i++) {
    page.drawLine({ start: { x: vx, y: yTop }, end: { x: vx, y: yTop - height }, thickness: 0.4, color: RULE });
    vx += widths[i] ?? 0;
  }
}

const rowHeight = (cells: Cell[]) => Math.max(1, ...cells.map((c) => c.lines.length)) * CELL_LINE + 2 * CELL_PAD_Y;

/** Hlavička první strany: nadpis, náhled a údaje ve dvou sloupcích. Vrátí y pod ní. */
function drawDocumentHeader(page: PDFPage, m: InventoryReportModel, fonts: Fonts, yTop: number): number {
  let y = yTop;
  drawTextLine(page, reportTitle(m), MARGIN_X, y, 15, fonts.fontBold);
  y -= 20;
  if (m.preview) {
    drawTextLine(page, `${PREVIEW_WATERMARK} — údaje se mohou změnit`, MARGIN_X, y, 9, fonts.fontBold, MUTED);
    y -= 13;
  }
  y -= 2;

  const fields = reportHeaderFields(m);
  const columns = [
    { x: MARGIN_X, w: 330, fields: fields.slice(0, 4) },
    { x: MARGIN_X + 350, w: USABLE_W - 350, fields: fields.slice(4) },
  ];
  const size = 8;
  const line = 10.5;
  let lowest = y;
  for (const col of columns) {
    let cy = y;
    for (const f of col.fields) {
      const label = `${f.label}: `;
      const labelW = fonts.fontBold.widthOfTextAtSize(label, size);
      const valueLines = wrapTextLines(f.value || "—", col.w - labelW, 4, (s) => fonts.font.widthOfTextAtSize(s, size));
      drawTextLine(page, label, col.x, cy, size, fonts.fontBold);
      valueLines.forEach((v, n) => drawTextLine(page, v, col.x + labelW, cy - n * line, size, fonts.font));
      cy -= Math.max(1, valueLines.length) * line;
    }
    lowest = Math.min(lowest, cy);
  }
  return lowest - 8;
}

/** Hlavička pokračovací strany: jeden řádek s nadpisem a identifikací. */
function drawRunningHeader(page: PDFPage, m: InventoryReportModel, fonts: Fonts, yTop: number): number {
  const text = [
    reportTitle(m),
    m.header.campaignName,
    m.header.categoryName ?? ALL_GROUPS_LABEL,
    `k datu ${formatReportDate(m.header.asOfDate)}`,
    ...(m.preview ? [PREVIEW_WATERMARK] : []),
  ].join(" · ");
  drawTextLine(
    page,
    fitTextToWidth(text, USABLE_W, (s) => fonts.fontBold.widthOfTextAtSize(s, 8.5)),
    MARGIN_X,
    yTop,
    8.5,
    fonts.fontBold
  );
  return yTop - 16;
}

const SIGNATURE_H = 96;

/** Podpisové bloky obou osob vedle sebe; pod nimi záznam z evidence (odevzdal / schválil). */
function drawSignatures(page: PDFPage, m: InventoryReportModel, fonts: Fonts, yTop: number) {
  const gap = 24;
  const w = (USABLE_W - gap) / 2;
  const boxH = 74;
  const blocks = [
    {
      title: "Osoba odpovědná za zjištění skutečného stavu",
      name: m.header.responsibleName,
      stamp: stampLine("Odevzdal", m.header.submitted),
    },
    {
      title: "Osoba odpovědná za provedení inventarizace",
      name: m.header.managerName,
      stamp: stampLine("Schválil", m.header.approved),
    },
  ];
  blocks.forEach((b, i) => {
    const x = MARGIN_X + i * (w + gap);
    page.drawRectangle({ x, y: yTop - boxH, width: w, height: boxH, borderColor: INK, borderWidth: 0.6 });
    drawTextLine(page, b.title, x + 8, yTop - 8, 8.5, fonts.fontBold);
    const measure = (s: string) => fonts.font.widthOfTextAtSize(s, 8.5);
    drawTextLine(page, "Jméno:", x + 8, yTop - 26, 8.5, fonts.font, MUTED);
    drawTextLine(page, fitTextToWidth(b.name, w - 70, measure), x + 58, yTop - 26, 8.5, fonts.font);
    drawTextLine(page, "Datum:", x + 8, yTop - 44, 8.5, fonts.font, MUTED);
    drawTextLine(page, "Podpis:", x + 8, yTop - 62, 8.5, fonts.font, MUTED);
    for (const ly of [yTop - 53, yTop - 71]) {
      page.drawLine({ start: { x: x + 58, y: ly }, end: { x: x + w - 12, y: ly }, thickness: 0.5, color: RULE });
    }
    if (b.stamp) {
      drawTextLine(
        page,
        fitTextToWidth(b.stamp, w, (s) => fonts.font.widthOfTextAtSize(s, 7.5)),
        x,
        yTop - boxH - 6,
        7.5,
        fonts.font,
        MUTED
      );
    }
  });
}

function drawWatermark(page: PDFPage, fonts: Fonts) {
  const size = 56;
  const angle = 28;
  const w = fonts.fontBold.widthOfTextAtSize(PREVIEW_WATERMARK, size);
  const rad = (angle * Math.PI) / 180;
  page.drawText(PREVIEW_WATERMARK, {
    x: PAGE_W / 2 - (w / 2) * Math.cos(rad) + (size / 3) * Math.sin(rad),
    y: PAGE_H / 2 - (w / 2) * Math.sin(rad) - (size / 3) * Math.cos(rad),
    size,
    font: fonts.fontBold,
    color: rgb(0.55, 0.55, 0.55),
    opacity: 0.22,
    rotate: degrees(angle),
  });
}

function drawFooter(page: PDFPage, m: InventoryReportModel, fonts: Fonts, n: number, total: number, generated: string) {
  const size = 7;
  const y = FOOTER_H - 8;
  page.drawLine({
    start: { x: MARGIN_X, y: FOOTER_H },
    end: { x: PAGE_W - MARGIN_X, y: FOOTER_H },
    thickness: 0.4,
    color: RULE,
  });
  const pageText = `Strana ${n} z ${total}`;
  const pageW = fonts.fontBold.widthOfTextAtSize(pageText, size);
  drawTextLine(page, pageText, PAGE_W - MARGIN_X - pageW, y, size, fonts.fontBold);
  const left = `${m.header.entity} · ${reportTitle(m)} · ${m.header.campaignName} · ${m.header.categoryName ?? ALL_GROUPS_LABEL} · vytvořeno ${generated}`;
  drawTextLine(
    page,
    fitTextToWidth(left, USABLE_W - pageW - 20, (s) => fonts.font.widthOfTextAtSize(s, size)),
    MARGIN_X,
    y,
    size,
    fonts.font,
    MUTED
  );
}

export async function renderInventoryReportPdf(
  m: InventoryReportModel,
  options: { now?: Date } = {}
): Promise<Uint8Array> {
  const { doc, font, fontBold } = await setupPdfWithFonts();
  const fonts: Fonts = { font, fontBold };
  doc.setTitle(`${reportTitle(m)} — ${m.header.campaignName}`);
  doc.setAuthor(m.header.entity);
  doc.setCreator("Integraf — Majetek");

  const columns = reportColumns(m);
  const scale = USABLE_W / columns.reduce((s, c) => s + c.pdfWidth, 0);
  const widths = columns.map((c) => c.pdfWidth * scale);
  const headCells: Cell[] = columns.map((c, i) => ({
    lines: wrapCell([c.title], widths[i] - 2 * CELL_PAD_X, fontBold, CELL_SIZE),
    align: c.align,
  }));
  const headH = rowHeight(headCells);

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;
  const newPage = (withTableHead: boolean) => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = pages.length === 0 ? drawDocumentHeader(page, m, fonts, PAGE_H - MARGIN_TOP) : drawRunningHeader(page, m, fonts, PAGE_H - MARGIN_TOP);
    pages.push(page);
    if (withTableHead) {
      drawRow(page, headCells, widths, y, headH, fontBold, HEAD_BG);
      y -= headH;
    }
  };

  newPage(true);
  if (m.rows.length === 0) {
    const text = m.kind === "rozdily" ? "Bez inventarizačních rozdílů." : "Žádné položky.";
    drawTextLine(page, text, MARGIN_X + CELL_PAD_X, y - 6, 8.5, font, MUTED);
    y -= 22;
  }
  m.rows.forEach((row, index) => {
    const cells: Cell[] = columns.map((c, i) => ({
      lines: wrapCell(c.text(row, index), widths[i] - 2 * CELL_PAD_X, font, CELL_SIZE),
      align: c.align,
    }));
    const h = rowHeight(cells);
    if (y - h < CONTENT_BOTTOM) newPage(true);
    drawRow(page, cells, widths, y, h, font);
    y -= h;
  });

  // Součty
  const totals = reportTotalsFields(m);
  const totalsH = 30;
  if (y - totalsH < CONTENT_BOTTOM) newPage(false);
  y -= 12;
  let tx = MARGIN_X;
  for (const t of totals) {
    const label = `${t.label}: `;
    drawTextLine(page, label, tx, y, 9, fontBold);
    const lw = fontBold.widthOfTextAtSize(label, 9);
    drawTextLine(page, t.value, tx + lw, y, 9, font);
    tx += lw + font.widthOfTextAtSize(t.value, 9) + 28;
  }
  y -= totalsH - 12;

  // Podpisy vždy celé na jedné (poslední) straně
  if (y - SIGNATURE_H < CONTENT_BOTTOM) newPage(false);
  drawSignatures(page, m, fonts, y - 6);

  const generated = formatReportMoment((options.now ?? new Date()).toISOString());
  pages.forEach((p, i) => {
    drawFooter(p, m, fonts, i + 1, pages.length, generated);
    if (m.preview) drawWatermark(p, fonts);
  });

  return doc.save();
}
