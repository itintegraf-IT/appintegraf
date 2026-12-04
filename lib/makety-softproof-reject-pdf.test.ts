import { describe, expect, it } from "vitest";
import {
  CLIENT_REJECT_NOTES_FILENAME_PREFIX,
  SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES,
  SOFTPROOF_REJECT_PDF_LABEL_MISMATCH,
  SOFTPROOF_REJECT_PDF_MAX_BYTES,
  buildClientRejectNotesFilename,
  filenameContainsLabelCode,
  sanitizeRejectPdfFilename,
  shouldAttachRejectPdfToEmail,
  validateSoftproofRejectPdf,
} from "./makety-softproof-reject-pdf";

function pdfBuffer(extra = ""): Buffer {
  return Buffer.from(`%PDF-1.4\n${extra}%%EOF\n`, "utf8");
}

describe("validateSoftproofRejectPdf", () => {
  it("přijme platné malé PDF s prefixem připomínek", () => {
    const content = pdfBuffer();
    const res = validateSoftproofRejectPdf({
      filename: "pripominky.pdf",
      mimeType: "application/pdf",
      size: content.length,
      content,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.filename).toBe(`${CLIENT_REJECT_NOTES_FILENAME_PREFIX}pripominky.pdf`);
      expect(res.contentType).toBe("application/pdf");
    }
  });

  it("odmítne prázdný soubor", () => {
    const res = validateSoftproofRejectPdf({
      filename: "x.pdf",
      mimeType: "application/pdf",
      content: Buffer.alloc(0),
    });
    expect(res.ok).toBe(false);
  });

  it("odmítne soubor bez PDF magic bytes", () => {
    const res = validateSoftproofRejectPdf({
      filename: "x.pdf",
      mimeType: "application/pdf",
      content: Buffer.from("not-a-pdf"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/PDF/i);
  });

  it("odmítne příliš velké PDF", () => {
    const content = Buffer.concat([
      Buffer.from("%PDF"),
      Buffer.alloc(SOFTPROOF_REJECT_PDF_MAX_BYTES),
    ]);
    const res = validateSoftproofRejectPdf({
      filename: "big.pdf",
      mimeType: "application/pdf",
      content,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/8 MB/);
  });

  it("odmítne ne-PDF MIME bez .pdf přípony", () => {
    const res = validateSoftproofRejectPdf({
      filename: "notes.txt",
      mimeType: "text/plain",
      content: pdfBuffer(),
    });
    expect(res.ok).toBe(false);
  });

  it("přijme PDF s kódem etikety v názvu", () => {
    const content = pdfBuffer();
    const res = validateSoftproofRejectPdf({
      filename: "korektura_03-03-541_v2.pdf",
      mimeType: "application/pdf",
      content,
      requiredLabelCode: "03-03-541",
    });
    expect(res.ok).toBe(true);
  });

  it("odmítne PDF bez kódu etikety v názvu", () => {
    const res = validateSoftproofRejectPdf({
      filename: "korektura_jiny.pdf",
      mimeType: "application/pdf",
      content: pdfBuffer(),
      requiredLabelCode: "03-03-541",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe(SOFTPROOF_REJECT_PDF_LABEL_MISMATCH);
  });

  it("při prázdném requiredLabelCode kontrolu přeskočí", () => {
    const res = validateSoftproofRejectPdf({
      filename: "bez-kodu.pdf",
      mimeType: "application/pdf",
      content: pdfBuffer(),
      requiredLabelCode: "  ",
    });
    expect(res.ok).toBe(true);
  });

  it("nemění bajty PDF (anotace /Annot procházejí beze změny)", () => {
    const content = pdfBuffer("/Annot << /Subtype /Text /Contents (bublina) >>");
    const before = Buffer.from(content);
    const res = validateSoftproofRejectPdf({
      filename: "korektura.pdf",
      mimeType: "application/pdf",
      content,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.content.equals(before)).toBe(true);
      expect(res.content).toBe(content);
      expect(res.content.toString("latin1")).toContain("/Annot");
    }
  });
});

describe("filenameContainsLabelCode", () => {
  it("najde kód i při _ místo -", () => {
    expect(filenameContainsLabelCode("notes_03_03_541.pdf", "03-03-541")).toBe(true);
  });

  it("nesouhlasí s jiným kódem", () => {
    expect(filenameContainsLabelCode("notes_02-01-100.pdf", "03-03-541")).toBe(false);
  });

  it("prázdný expected → true", () => {
    expect(filenameContainsLabelCode("x.pdf", null)).toBe(true);
    expect(filenameContainsLabelCode("x.pdf", "")).toBe(true);
  });
});

describe("sanitizeRejectPdfFilename", () => {
  it("doplní .pdf a ořeže cestu", () => {
    expect(sanitizeRejectPdfFilename("../../foo/bar")).toBe(".._.._foo_bar.pdf");
  });

  it("ponechá platný název", () => {
    expect(sanitizeRejectPdfFilename("Komentáře (1).pdf")).toMatch(/\.pdf$/i);
  });
});

describe("buildClientRejectNotesFilename / attach limit", () => {
  it("přidá prefix připomínek", () => {
    expect(buildClientRejectNotesFilename("notes.pdf")).toBe(
      `${CLIENT_REJECT_NOTES_FILENAME_PREFIX}notes.pdf`
    );
  });

  it("neduplikuje prefix", () => {
    const once = `${CLIENT_REJECT_NOTES_FILENAME_PREFIX}x.pdf`;
    expect(buildClientRejectNotesFilename(once)).toBe(once);
  });

  it("SMTP attach jen do 5 MB", () => {
    expect(shouldAttachRejectPdfToEmail(1000)).toBe(true);
    expect(shouldAttachRejectPdfToEmail(SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES)).toBe(true);
    expect(shouldAttachRejectPdfToEmail(SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES + 1)).toBe(false);
    expect(SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES).toBeLessThan(SOFTPROOF_REJECT_PDF_MAX_BYTES);
  });
});
