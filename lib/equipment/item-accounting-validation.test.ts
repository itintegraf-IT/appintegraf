import { describe, expect, it } from "vitest";
import { validateItemAccounting } from "./item-accounting-validation";
import { SMALL_ASSET_GL_ACCOUNT } from "./cost-centers";

describe("validateItemAccounting", () => {
  it("odmítne středisko mimo číselník (i starý kód)", () => {
    expect(validateItemAccounting({ cost_center: "140" })).toEqual({
      ok: false,
      field: "cost_center",
      error: "Neznámé středisko",
    });
  });

  it("přijme platné hodnoty, datum jako UTC půlnoc", () => {
    const r = validateItemAccounting({
      cost_center: "1010",
      gl_account: SMALL_ASSET_GL_ACCOUNT,
      in_service_date: "2026-11-12",
    });
    expect(r).toEqual({
      ok: true,
      value: {
        in_service_date: new Date(Date.UTC(2026, 10, 12)),
        cost_center: "1010",
        gl_account: "501700",
      },
    });
    if (r.ok) expect(r.value.in_service_date!.toISOString()).toBe("2026-11-12T00:00:00.000Z");
  });

  it("účet musí být 3–6 číslic", () => {
    const err = { ok: false, field: "gl_account", error: "Účet musí být číslo (3–6 číslic)" };
    expect(validateItemAccounting({ gl_account: "50170A" })).toEqual(err);
    expect(validateItemAccounting({ gl_account: "12" })).toEqual(err);
    expect(validateItemAccounting({ gl_account: "1234567" })).toEqual(err);
    expect(validateItemAccounting({ gl_account: "501" })).toMatchObject({ ok: true, value: { gl_account: "501" } });
  });

  it("odmítne neexistující nebo špatně zapsané datum", () => {
    const err = { ok: false, field: "in_service_date", error: "Neplatné datum zařazení" };
    expect(validateItemAccounting({ in_service_date: "2026-02-30" })).toEqual(err);
    expect(validateItemAccounting({ in_service_date: "12.11.2026" })).toEqual(err);
    expect(validateItemAccounting({ in_service_date: 20261112 })).toEqual(err);
  });

  it("prázdné řetězce a chybějící hodnoty → null", () => {
    const empty = { ok: true, value: { in_service_date: null, cost_center: null, gl_account: null } };
    expect(validateItemAccounting({ in_service_date: "", cost_center: "", gl_account: "" })).toEqual(empty);
    expect(validateItemAccounting({ in_service_date: "  ", cost_center: " ", gl_account: "  " })).toEqual(empty);
    expect(validateItemAccounting({})).toEqual(empty);
    expect(validateItemAccounting({ in_service_date: null, cost_center: null, gl_account: null })).toEqual(empty);
  });

  it("ořízne mezery kolem kódu a účtu", () => {
    expect(validateItemAccounting({ cost_center: " 1051 ", gl_account: " 501700 " })).toMatchObject({
      ok: true,
      value: { cost_center: "1051", gl_account: "501700" },
    });
  });

  it("jiný typ než text u střediska a účtu odmítne", () => {
    expect(validateItemAccounting({ cost_center: 1010 })).toMatchObject({ ok: false, field: "cost_center" });
    expect(validateItemAccounting({ gl_account: 501700 })).toMatchObject({ ok: false, field: "gl_account" });
  });
});
