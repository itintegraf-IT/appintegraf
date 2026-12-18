/**
 * Převod první stránky PDF na JPEG na serveru (import / miniatury produktů).
 * Používá @napi-rs/canvas (prebuilt binárky, bez libcairo na serveru).
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export type PdfToJpegResult =
  | { ok: true; buffer: Buffer }
  | { ok: false; reason: string };

/** Node 20.x v engines nemusí mít nativní Promise.withResolvers (pdfjs 5 ho očekává). */
export function ensurePromiseWithResolvers(): void {
  if (typeof Promise.withResolvers === "function") return;
  Promise.withResolvers = function withResolvers<T = unknown>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

/**
 * Worker ze stejného pdfjs-dist balíku. Při chybě resoluce (Next runtime)
 * worker nenastavíme — pdfjs běží na main thread.
 */
function pinPdfjsWorker(
  pdfjs: { GlobalWorkerOptions: { workerSrc: string } }
): void {
  try {
    const req = createRequire(
      pathToFileURL(join(process.cwd(), "package.json")).href
    );
    if (typeof req?.resolve !== "function") {
      console.warn("[pdf-preview] worker pin skipped: require.resolve unavailable");
      return;
    }
    const workerPath = req.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.warn("[pdf-preview] worker pin skipped:", detail);
  }
}

/**
 * Převod PDF → JPEG s důvodem selhání (pro API / logy).
 * Při chybě loguje `[pdf-preview]` a vrací `{ ok: false, reason }`.
 */
export async function pdfBufferToJpegResult(
  pdfBuffer: Buffer,
  opts?: { maxSide?: number; jpegQuality?: number; maxScale?: number }
): Promise<PdfToJpegResult> {
  const maxSide = opts?.maxSide ?? 900;
  const jpegQuality = opts?.jpegQuality ?? 0.88;
  /** Miniatury default 2; hi-res download e-shopu může jít výš (např. 8). */
  const maxScale = opts?.maxScale ?? 2;

  if (
    pdfBuffer.length < 5 ||
    pdfBuffer[0] !== 0x25 ||
    pdfBuffer[1] !== 0x50 ||
    pdfBuffer[2] !== 0x44 ||
    pdfBuffer[3] !== 0x46
  ) {
    const reason = "Soubor není platné PDF (chybí hlavička %PDF).";
    console.warn("[pdf-preview]", reason);
    return { ok: false, reason };
  }

  try {
    ensurePromiseWithResolvers();

    const canvasMod = await importOptionalCanvas();
    if (!canvasMod) {
      const reason =
        lastCanvasLoadError ??
        "Modul @napi-rs/canvas se nepodařilo načíst (npm run verify:canvas).";
      console.error("[pdf-preview]", reason);
      return { ok: false, reason };
    }

    const { createCanvas } = canvasMod;
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pinPdfjsWorker(pdfjs);

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });
    const pdf = await loadingTask.promise;

    try {
      const page = await pdf.getPage(1);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(
        maxSide / Math.max(baseViewport.width, baseViewport.height),
        maxScale
      );
      const viewport = page.getViewport({ scale });

      const canvas = createCanvas(
        Math.floor(viewport.width),
        Math.floor(viewport.height)
      );
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        const reason = "Nepodařilo se vytvořit 2D kontext canvas.";
        console.error("[pdf-preview]", reason);
        return { ok: false, reason };
      }

      await page
        .render({
          canvas,
          canvasContext: ctx,
          viewport,
        } as unknown as Parameters<typeof page.render>[0])
        .promise;

      const quality = Math.min(100, Math.max(1, Math.round(jpegQuality * 100)));
      const encoded = await canvas.encode("jpeg", quality);
      return { ok: true, buffer: Buffer.from(encoded) };
    } finally {
      await pdf.destroy();
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error("[pdf-preview] render failed:", reason);
    return { ok: false, reason: `Převod PDF na náhled selhal: ${reason}` };
  }
}

/** Kompatibilní wrapper — vrací Buffer nebo null. */
export async function pdfBufferToJpeg(
  pdfBuffer: Buffer,
  opts?: { maxSide?: number; jpegQuality?: number; maxScale?: number }
): Promise<Buffer | null> {
  const result = await pdfBufferToJpegResult(pdfBuffer, opts);
  return result.ok ? result.buffer : null;
}

export type CanvasLoadDiagnostics = {
  available: boolean;
  error: string | null;
};

let lastCanvasLoadError: string | null = null;

export function getCanvasLoadDiagnostics(): CanvasLoadDiagnostics {
  return {
    available: lastCanvasLoadError === null,
    error: lastCanvasLoadError,
  };
}

export async function isPdfThumbnailGenerationAvailable(): Promise<boolean> {
  const mod = await importOptionalCanvas();
  return mod !== null;
}

export async function probeCanvasAvailability(): Promise<CanvasLoadDiagnostics> {
  const mod = await importOptionalCanvas();
  if (mod) {
    try {
      const canvas = mod.createCanvas(1, 1);
      if (typeof canvas.encode !== "function") {
        lastCanvasLoadError = "createCanvas nevrátil očekávané API (encode)";
        return { available: false, error: lastCanvasLoadError };
      }
      lastCanvasLoadError = null;
      return { available: true, error: null };
    } catch (e) {
      lastCanvasLoadError = e instanceof Error ? e.message : String(e);
      return { available: false, error: lastCanvasLoadError };
    }
  }
  return {
    available: false,
    error: lastCanvasLoadError ?? "Modul @napi-rs/canvas se nepodařilo načíst",
  };
}

type NapiCanvas = {
  getContext: (type: "2d") => unknown;
  encode: (mime: "jpeg" | "png", quality?: number) => Promise<Uint8Array>;
};

type NapiCanvasModule = {
  createCanvas: (w: number, h: number) => NapiCanvas;
};

function formatLoadError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

async function importOptionalCanvas(): Promise<NapiCanvasModule | null> {
  try {
    const mod = await import("@napi-rs/canvas");
    lastCanvasLoadError = null;
    return mod as unknown as NapiCanvasModule;
  } catch (e) {
    lastCanvasLoadError = formatLoadError(e);
    console.error("[iml] @napi-rs/canvas unavailable:", lastCanvasLoadError);
    return null;
  }
}
