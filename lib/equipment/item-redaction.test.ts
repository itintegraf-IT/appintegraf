import { describe, expect, it } from "vitest";
import { redactItemsForReader, withoutOriginNote } from "./item-redaction";

/** Vymyšlená data. */
const item = { id: 1, name: "Židle", origin_note: "[import:test:1]" };

describe("withoutOriginNote", () => {
  it("odebere origin_note a ostatní pole nechá", () => {
    const out = withoutOriginNote(item);
    expect(out).toEqual({ id: 1, name: "Židle" });
    expect(out).not.toHaveProperty("origin_note");
    expect(item.origin_note).toBe("[import:test:1]");
  });

  it("položka bez origin_note zůstane stejná", () => {
    expect(withoutOriginNote({ id: 2 })).toEqual({ id: 2 });
  });
});

describe("redactItemsForReader", () => {
  it("správa evidence dostane položky beze změny", () => {
    expect(redactItemsForReader([item], true)).toEqual([item]);
  });

  it("ostatní dostanou položky bez origin_note", () => {
    const out = redactItemsForReader([item], false);
    expect(out).toEqual([{ id: 1, name: "Židle" }]);
  });
});
