"use client";

import { useEffect, useRef } from "react";
import type { Html5Qrcode } from "html5-qrcode";
import { createScanGate } from "@/lib/equipment/scan-gate";

type Props = {
  /**
   * Kód z kamery (oříznutý, neprázdný). Vrácené `false` = kód teď nejde zpracovat (obrazovka
   * je zaneprázdněná) — brána si ho nezapamatuje a další snímek ho nabídne znovu.
   */
  onCode: (code: string) => boolean | void;
  /** Dočasně ignorovat kódy (např. otevřený dialog); kamera běží dál. */
  paused?: boolean;
  /** Kamera nejde spustit (HTTPS, oprávnění, zařízení bez kamery). */
  onError?: (message: string) => void;
  /** Změna hodnoty vymaže paměť brány (nová místnost, přepnutí režimu) — vše lze naskenovat znovu. */
  resetKey?: string | number;
  /** Id kontejneru náhledu (Html5Qrcode hledá prvek podle id). */
  elementId?: string;
};

export const CAMERA_START_ERROR = "Kameru nelze spustit – použijte ruční zadání (HTTPS / oprávnění).";

/**
 * Náhled kamery se čtečkou QR kódů (html5-qrcode). Kód, který drží v záběru, hlídá
 * `createScanGate` — zpracuje se jednou a znovu až po oddálení kamery.
 * Kamera se spouští jednou po připojení a vypne se při odchodu ze stránky.
 */
export function QrCameraReader({
  onCode,
  paused = false,
  onError,
  resetKey,
  elementId = "equipment-qr-reader",
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  /** Brána proti opakovanému zpracování kódu, který drží v záběru kamery. */
  const gateRef = useRef(createScanGate());
  // Kamera volá vždy nejnovější props (efekt kamery běží jen jednou).
  const onCodeRef = useRef(onCode);
  const onErrorRef = useRef(onError);
  const pausedRef = useRef(paused);
  onCodeRef.current = onCode;
  onErrorRef.current = onError;
  pausedRef.current = paused;

  useEffect(() => {
    gateRef.current.reset();
  }, [resetKey]);

  useEffect(() => {
    let cancelled = false;
    let scanner: Html5Qrcode | null = null;
    let started: Promise<unknown> | null = null;

    const handleDecoded = (decoded: string) => {
      const code = decoded.trim();
      if (!code || pausedRef.current) return;
      const now = Date.now();
      if (!gateRef.current.shouldHandle(code, now)) return;
      if (onCodeRef.current(code) === false) return;
      gateRef.current.markHandled(code, now);
    };

    (async () => {
      if (!containerRef.current) return;
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        scanner = new Html5Qrcode(elementId);
        started = scanner.start(
          { facingMode: "environment" },
          // Čtvercový náhled: na výšku telefonu zůstane stav nad kamerou i tlačítka pod ní na obrazovce.
          { fps: 8, qrbox: { width: 240, height: 240 }, aspectRatio: 1 },
          (decoded) => {
            if (!cancelled) handleDecoded(decoded);
          },
          () => undefined
        );
        await started;
      } catch {
        if (!cancelled) onErrorRef.current?.(CAMERA_START_ERROR);
      }
    })();
    return () => {
      cancelled = true;
      const s = scanner;
      // Kamera se vypne, i když odchod přišel během dotazu na povolení (start ještě běží).
      // Bez clear(): ten hledá kontejner podle id až při volání a po rychlém návratu
      // na stránku by vymazal náhled nové kamery. Starý kontejner odstraní React.
      if (s && started) {
        void started.then(() => s.stop()).catch(() => undefined);
      }
    };
    // Kamera se spouští jen jednou; id kontejneru se za běhu nemění.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Vzhled (paleta B): tmavá plocha náhledu z --mj-ink (terén je vždy světlý, takže zůstane tmavá), rohy 8 px.
  return (
    <div
      id={elementId}
      ref={containerRef}
      className="overflow-hidden rounded-[var(--mj-radius-lg)] bg-[var(--mj-ink)]"
    />
  );
}
