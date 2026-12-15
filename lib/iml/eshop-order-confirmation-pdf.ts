import { PDFFont, rgb } from "pdf-lib";
import { setupPdfWithFonts } from "@/lib/vyroba/protocol/fonts";

export type EshopOrderConfirmationPdfInput = {
  orderNumber: string;
  orderDate: Date;
  customerName: string;
  ordererName: string;
  ordererEmail: string;
  shippingLines: string[];
  notes: string | null;
  total: number | null;
  items: Array<{
    code: string;
    label: string;
    quantity: number;
    unitPrice: number | null;
    subtotal: number | null;
  }>;
};

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return (
    new Intl.NumberFormat("cs-CZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n) + " Kč"
  );
}

function trunc(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + "…";
}

function wrapTextLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: (s: string) => number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["—"];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);

  // Pokud jedno slovo přesahuje šířku, ořízni.
  return lines.map((line) => {
    if (measure(line) <= maxWidth) return line;
    let cut = line;
    while (cut.length > 1 && measure(cut + "…") > maxWidth) {
      cut = cut.slice(0, -1);
    }
    return cut + "…";
  });
}

/** Potvrzení objednávky z e-shopu (A4 PDF). */
export async function buildEshopOrderConfirmationPdf(
  input: EshopOrderConfirmationPdfInput
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { doc, font, fontBold } = await setupPdfWithFonts();
  const page = doc.addPage([595.28, 841.89]); // A4
  const margin = 40;
  const pageW = page.getWidth();
  const pageH = page.getHeight();
  const contentRight = pageW - margin;
  let y = pageH - margin;

  const draw = (
    text: string,
    opts: { size?: number; bold?: boolean; x?: number } = {}
  ) => {
    const size = opts.size ?? 10;
    page.drawText(text, {
      x: opts.x ?? margin,
      y,
      size,
      font: opts.bold ? fontBold : font,
      color: rgb(0.15, 0.15, 0.15),
    });
  };

  const drawRight = (
    text: string,
    rightX: number,
    opts: { size?: number; bold?: boolean; yPos?: number } = {}
  ) => {
    const size = opts.size ?? 9;
    const f: PDFFont = opts.bold ? fontBold : font;
    const w = f.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: rightX - w,
      y: opts.yPos ?? y,
      size,
      font: f,
      color: rgb(0.15, 0.15, 0.15),
    });
  };

  draw("Potvrzení objednávky – Integraf IML e-shop", { size: 14, bold: true });
  y -= 22;
  draw(`Objednávka ${input.orderNumber}`, { size: 12, bold: true });
  y -= 16;
  draw(
    `Datum: ${input.orderDate.toLocaleDateString("cs-CZ", {
      day: "2-digit",
      month: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })}`
  );
  y -= 14;
  draw(`Zákazník: ${trunc(input.customerName, 80)}`);
  y -= 14;
  draw(`Objednal: ${trunc(`${input.ordererName} (${input.ordererEmail})`, 90)}`);
  y -= 20;

  if (input.shippingLines.length > 0) {
    draw("Doručení", { bold: true, size: 11 });
    y -= 14;
    for (const line of input.shippingLines) {
      if (!line.trim()) continue;
      draw(trunc(line, 95));
      y -= 13;
    }
    y -= 8;
  }

  if (input.notes?.trim()) {
    draw("Poznámka", { bold: true, size: 11 });
    y -= 14;
    draw(trunc(input.notes.trim(), 95));
    y -= 18;
  }

  draw("Položky", { bold: true, size: 11 });
  y -= 16;

  // Sloupce zprava: Celkem | Cena/ks | Množství | Produkt (zbytek)
  const colSubRight = contentRight;
  const colUnitRight = contentRight - 95;
  const colQtyRight = contentRight - 95 - 85;
  const colProductLeft = margin;
  const colProductWidth = colQtyRight - 12 - colProductLeft;
  const colQtyLeft = colQtyRight - 70;
  const colUnitLeft = colUnitRight - 80;

  const headerY = y;
  page.drawText("Produkt", {
    x: colProductLeft,
    y: headerY,
    size: 9,
    font: fontBold,
  });
  page.drawText("Množství", {
    x: colQtyLeft,
    y: headerY,
    size: 9,
    font: fontBold,
  });
  page.drawText("Cena/ks", {
    x: colUnitLeft,
    y: headerY,
    size: 9,
    font: fontBold,
  });
  drawRight("Celkem", colSubRight, { size: 9, bold: true, yPos: headerY });
  y -= 6;
  page.drawLine({
    start: { x: margin, y },
    end: { x: contentRight, y },
    thickness: 0.8,
    color: rgb(0.7, 0.7, 0.7),
  });
  y -= 14;

  const rowSize = 9;
  const lineGap = 11;

  for (const it of input.items) {
    if (y < margin + 60) break;

    const title =
      [it.code, it.label].filter(Boolean).join(" · ") || "Produkt";
    const titleLines = wrapTextLines(
      title,
      colProductWidth,
      3,
      (s) => font.widthOfTextAtSize(s, rowSize)
    );
    const rowTop = y;
    for (let i = 0; i < titleLines.length; i++) {
      page.drawText(titleLines[i], {
        x: colProductLeft,
        y: rowTop - i * lineGap,
        size: rowSize,
        font,
        color: rgb(0.15, 0.15, 0.15),
      });
    }

    const qtyText = `${it.quantity.toLocaleString("cs-CZ")} ks`;
    drawRight(qtyText, colQtyRight, { size: rowSize, yPos: rowTop });
    drawRight(money(it.unitPrice), colUnitRight, {
      size: rowSize,
      yPos: rowTop,
    });
    drawRight(money(it.subtotal), colSubRight, {
      size: rowSize,
      yPos: rowTop,
    });

    y -= Math.max(lineGap, titleLines.length * lineGap) + 4;
  }

  y -= 6;
  page.drawLine({
    start: { x: margin, y },
    end: { x: contentRight, y },
    thickness: 0.8,
    color: rgb(0.7, 0.7, 0.7),
  });
  y -= 18;
  draw(`Součet objednávky: ${money(input.total)}`, { bold: true, size: 11 });
  y -= 28;
  page.drawText(
    "Tento doklad je potvrzením přijetí objednávky z IML e-shopu. Ceny uvedl zákazník dle smlouvy.",
    {
      x: margin,
      y,
      size: 8,
      font,
      color: rgb(0.4, 0.4, 0.4),
    }
  );

  const bytes = await doc.save();
  const safeNum = input.orderNumber.replace(/[^\w.-]+/g, "_");
  return {
    bytes,
    filename: `objednavka-${safeNum}.pdf`,
  };
}
