import { describe, expect, it } from "vitest";
import { transferHasProtocol, transferSourceLabel } from "./transfer-source";

describe("transferSourceLabel", () => {
  it.each([
    ["scan", "Sken"],
    ["manual", "Ručně"],
    ["bulk", "Hromadně"],
    ["import", "Z původní evidence"],
    ["inventory", "Inventura"],
    ["neco", "Jiné"],
    [null, "Jiné"],
  ] as const)("%s → %s", (source, label) => {
    expect(transferSourceLabel(source)).toBe(label);
  });
});

describe("transferHasProtocol", () => {
  it.each([
    ["scan", true],
    ["manual", true],
    ["bulk", true],
    ["import", false],
    ["inventory", false],
  ] as const)("%s → %s", (source, expected) => {
    expect(transferHasProtocol(source)).toBe(expected);
  });
});
