import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ensurePromiseWithResolvers,
  pdfBufferToJpegResult,
} from "./iml-product-preview-pdf-server";

describe("ensurePromiseWithResolvers", () => {
  it("doplní Promise.withResolvers když chybí", () => {
    const original = Promise.withResolvers;
    // @ts-expect-error — záměrně odebereme pro test polyfillu
    delete (Promise as { withResolvers?: unknown }).withResolvers;
    expect(typeof Promise.withResolvers).toBe("undefined");

    ensurePromiseWithResolvers();
    expect(typeof Promise.withResolvers).toBe("function");

    const { promise, resolve } = Promise.withResolvers<number>();
    resolve(42);
    return expect(promise).resolves.toBe(42).finally(() => {
      if (original) {
        Promise.withResolvers = original;
      }
    });
  });
});

describe("pdfBufferToJpegResult", () => {
  it("odmítne buffer bez %PDF hlavičky", async () => {
    const r = await pdfBufferToJpegResult(Buffer.from("not-a-pdf"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toMatch(/PDF/i);
    }
  });

  it("převede vzorové PDF na JPEG (když je soubor k dispozici)", async () => {
    const sample = "public/uploads/makety/1780553588035_xezolhdzsx.pdf";
    if (!existsSync(sample)) {
      return;
    }
    const buf = readFileSync(sample);
    const r = await pdfBufferToJpegResult(buf, { maxSide: 400, maxScale: 2 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.buffer.length).toBeGreaterThan(1000);
      expect(r.buffer[0]).toBe(0xff);
      expect(r.buffer[1]).toBe(0xd8);
    }
  }, 60_000);
});
