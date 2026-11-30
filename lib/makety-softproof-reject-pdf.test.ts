import { describe, expect, it } from "vitest";
import {
  CLIENT_REJECT_NOTES_FILENAME_PREFIX,
  SOFTPROOF_REJECT_PDF_ATTACH_MAX_BYTES,
  SOFTPROOF_REJECT_PDF_MAX_BYTES,
  buildClientRejectNotesFilename,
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
