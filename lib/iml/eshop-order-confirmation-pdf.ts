import { rgb } from "pdf-lib";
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

/** Potvrzení objednávky z e-shopu (A4 PDF). */
export async function buildEshopOrderConfirmationPdf(
  input: EshopOrderConfirmationPdfInput
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { doc, font, fontBold } = await setupPdfWithFonts();
  const page = doc.addPage([595.28, 841.89]); // A4
  const margin = 40;
  const pageW = page.getWidth();
  const pageH = page.getHeight();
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

  const colCode = margin;
  const colQty = margin + 160;
  const colUnit = margin + 230;
  const colSub = margin + 340;

  const headerY = y;
  page.drawText("Produkt", { x: colCode, y: headerY, size: 9, font: fontBold });
  page.drawText("Množství", { x: colQty, y: headerY, size: 9, font: fontBold });
  page.drawText("Cena/ks", { x: colUnit, y: headerY, size: 9, font: fontBold });
  page.drawText("Celkem", { x: colSub, y: headerY, size: 9, font: fontBold });
  y -= 6;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageW - margin, y },
    thickness: 0.8,
    color: rgb(0.7, 0.7, 0.7),
  });
  y -= 14;

  for (const it of input.items) {
    if (y < margin + 60) {
      // jednoduchý přetečení na další stránku neřešíme u typických B2B košíků;
      // pokud by položek bylo hodně, zkrátíme label.
      break;
    }
    const title = trunc(
      [it.code, it.label].filter(Boolean).join(" · ") || "Produkt",
      42
    );
    page.drawText(title, { x: colCode, y, size: 9, font });
    page.drawText(`${it.quantity} ks`, { x: colQty, y, size: 9, font });
    page.drawText(money(it.unitPrice), { x: colUnit, y, size: 9, font });
    page.drawText(money(it.subtotal), { x: colSub, y, size: 9, font });
    y -= 14;
  }

  y -= 6;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageW - margin, y },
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
