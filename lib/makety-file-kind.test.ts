import { describe, expect, it } from "vitest";
import {
  isClientRejectNotesDocumentType,
  isSoftproofDocumentType,
  maketyFileKindLabel,
  parseMaketyFileKind,
  requireMaketyFileKind,
} from "@/lib/makety-file-kind";

describe("makety-file-kind", () => {
  it("parsuje platné typy včetně připomínek klienta", () => {
    expect(parseMaketyFileKind("softproof")).toBe("softproof");
    expect(parseMaketyFileKind("PRINT_DATA")).toBe("print_data");
    expect(parseMaketyFileKind("other")).toBe("other");
    expect(parseMaketyFileKind("client_reject_notes")).toBe("client_reject_notes");
  });

  it("odmítne neplatné a system typ v requireMaketyFileKind", () => {
    expect(parseMaketyFileKind("")).toBeNull();
    expect(parseMaketyFileKind("pdf")).toBeNull();
    expect(requireMaketyFileKind(null).ok).toBe(false);
    expect(requireMaketyFileKind("client_reject_notes").ok).toBe(false);
    expect(requireMaketyFileKind("softproof").ok).toBe(true);
  });

  it("labely", () => {
    expect(maketyFileKindLabel("softproof")).toContain("Softproof");
    expect(maketyFileKindLabel("print_data")).toBe("Tisková data");
    expect(maketyFileKindLabel("client_reject_notes")).toBe("Připomínky klienta");
  });

  it("isSoftproofDocumentType jen softproof", () => {
    expect(isSoftproofDocumentType("softproof")).toBe(true);
    expect(isSoftproofDocumentType("SOFTPROOF")).toBe(true);
    expect(isSoftproofDocumentType("print_data")).toBe(false);
    expect(isSoftproofDocumentType("client_reject_notes")).toBe(false);
    expect(isSoftproofDocumentType("other")).toBe(false);
    expect(isSoftproofDocumentType(null)).toBe(false);
    expect(isSoftproofDocumentType("")).toBe(false);
  });

  it("isClientRejectNotesDocumentType", () => {
    expect(isClientRejectNotesDocumentType("client_reject_notes")).toBe(true);
    expect(isClientRejectNotesDocumentType("softproof")).toBe(false);
  });
});
