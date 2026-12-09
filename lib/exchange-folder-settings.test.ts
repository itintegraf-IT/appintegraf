import { describe, expect, it } from "vitest";
import {
  looksLikeUncPath,
  normalizeExchangePath,
} from "./exchange-folder-settings";

describe("normalizeExchangePath (win32)", () => {
  it("sjednotí lomítka a zachová UNC prefix", () => {
    expect(normalizeExchangePath("//SRV-IGFiles/NewIgis/IN", "win32")).toBe(
      "\\\\SRV-IGFiles\\NewIgis\\IN"
    );
    expect(
      normalizeExchangePath("\\\\SRV-IGFiles\\NewIgis\\IN", "win32")
    ).toBe("\\\\SRV-IGFiles\\NewIgis\\IN");
  });

  it("zhustí trojitá lomítka na začátku", () => {
    expect(normalizeExchangePath("\\\\\\SRV\\share\\folder", "win32")).toBe(
      "\\\\SRV\\share\\folder"
    );
  });

  it("ořeže trailing backslash u podsložky", () => {
    expect(normalizeExchangePath("\\\\SRV\\share\\IN\\", "win32")).toBe(
      "\\\\SRV\\share\\IN"
    );
  });

  it("ořeže trailing u kořene share", () => {
    expect(normalizeExchangePath("\\\\SRV\\share\\", "win32")).toBe(
      "\\\\SRV\\share"
    );
  });

  it("prázdné zůstane prázdné", () => {
    expect(normalizeExchangePath("  ", "win32")).toBe("");
    expect(normalizeExchangePath(null, "win32")).toBe("");
  });
});

describe("normalizeExchangePath (linux)", () => {
  it("ponechá POSIX mount cestu s lomítky", () => {
    expect(normalizeExchangePath("/mnt/newigis/IN", "linux")).toBe(
      "/mnt/newigis/IN"
    );
    expect(normalizeExchangePath("/mnt/newigis/IN/", "linux")).toBe(
      "/mnt/newigis/IN"
    );
  });

  it("sjednotí zpětná lomítka na forward u mount cesty", () => {
    expect(normalizeExchangePath("\\mnt\\newigis\\out", "linux")).toBe(
      "/mnt/newigis/out"
    );
  });

  it("nezkazí kořen /", () => {
    expect(normalizeExchangePath("/", "linux")).toBe("/");
  });

  it("prázdné zůstane prázdné", () => {
    expect(normalizeExchangePath("  ", "linux")).toBe("");
  });
});

describe("looksLikeUncPath", () => {
  it("pozná UNC a //server", () => {
    expect(looksLikeUncPath("\\\\192.168.40.247\\NewIgis\\IN")).toBe(true);
    expect(looksLikeUncPath("//192.168.40.247/NewIgis/IN")).toBe(true);
    expect(looksLikeUncPath("/mnt/newigis/IN")).toBe(false);
    expect(looksLikeUncPath("C:\\data\\in")).toBe(false);
  });
});
