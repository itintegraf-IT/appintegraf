import { describe, expect, it } from "vitest";
import {
  isClientRejectNotesDocumentType,
  isClientSourceDocumentType,
  isSoftproofDocumentType,
  maketyFileKindBadgeClass,
  maketyFileKindLabel,
  maketyFileKindRowClass,
  parseMaketyFileKind,
  requireMaketyFileKind,
} from "@/lib/makety-file-kind";

describe("makety-file-kind", () => {
  it("parsuje platné typy včetně podkladu a připomínek klienta", () => {
    expect(parseMaketyFileKind("softproof")).toBe("softproof");
    expect(parseMaketyFileKind("PRINT_DATA")).toBe("print_data");
    expect(parseMaketyFileKind("client_source")).toBe("client_source");
    expect(parseMaketyFileKind("CLIENT_SOURCE")).toBe("client_source");
    expect(parseMaketyFileKind("other")).toBe("other");
    expect(parseMaketyFileKind("client_reject_notes")).toBe("client_reject_notes");
  });

  it("odmítne neplatné a system typ v requireMaketyFileKind", () => {
    expect(parseMaketyFileKind("")).toBeNull();
    expect(parseMaketyFileKind("pdf")).toBeNull();
    expect(requireMaketyFileKind(null).ok).toBe(false);
    expect(requireMaketyFileKind("client_reject_notes").ok).toBe(false);
    expect(requireMaketyFileKind("softproof").ok).toBe(true);
    expect(requireMaketyFileKind("client_source").ok).toBe(true);
  });

  it("labely", () => {
    expect(maketyFileKindLabel("softproof")).toContain("Softproof");
    expect(maketyFileKindLabel("print_data")).toBe("Tisková data");
    expect(maketyFileKindLabel("client_source")).toBe("Podklad od klienta");
    expect(maketyFileKindLabel("client_reject_notes")).toBe("Připomínky klienta");
  });

  it("isSoftproofDocumentType jen softproof", () => {
    expect(isSoftproofDocumentType("softproof")).toBe(true);
    expect(isSoftproofDocumentType("SOFTPROOF")).toBe(true);
    expect(isSoftproofDocumentType("print_data")).toBe(false);
    expect(isSoftproofDocumentType("client_source")).toBe(false);
    expect(isSoftproofDocumentType("client_reject_notes")).toBe(false);
    expect(isSoftproofDocumentType("other")).toBe(false);
    expect(isSoftproofDocumentType(null)).toBe(false);
    expect(isSoftproofDocumentType("")).toBe(false);
  });

  it("isClientRejectNotesDocumentType", () => {
    expect(isClientRejectNotesDocumentType("client_reject_notes")).toBe(true);
    expect(isClientRejectNotesDocumentType("softproof")).toBe(false);
  });

  it("isClientSourceDocumentType a výrazný rámeček", () => {
    expect(isClientSourceDocumentType("client_source")).toBe(true);
    expect(isClientSourceDocumentType("other")).toBe(false);
    expect(maketyFileKindBadgeClass("client_source")).toContain("orange");
    expect(maketyFileKindRowClass("client_source")).toContain("border-orange");
    expect(maketyFileKindRowClass("softproof")).not.toContain("border-orange");
  });
});
