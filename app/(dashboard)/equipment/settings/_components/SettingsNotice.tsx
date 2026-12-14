import type { ReactNode } from "react";

import { Alert, type AlertTone } from "../../_components/ui/Alert";

/**
 * Hláška importů v Nastavení (Ceny z ABRA Gen, Převzetí stavu) přímo z hlášení sady (`Alert`).
 *
 * Nahrazuje dřívější `StatusMessage` z inventury se stejným výstupem: chyba jako `role="alert"` s nadpisem
 * „Chyba“, ostatní tóny jako `role="status"`; hlavní text v odstavci, volitelný doplněk (druhý řádek) pod ním.
 */

export type SettingsMessage = { tone: "success" | "warning" | "info" | "error"; text: string };

const ALERT_TONE: Record<SettingsMessage["tone"], AlertTone> = {
  success: "success",
  warning: "warning",
  info: "info",
  error: "danger",
};

export function SettingsNotice({ message, children }: { message: SettingsMessage; children?: ReactNode }) {
  return (
    <Alert tone={ALERT_TONE[message.tone]}>
      <p className="m-0">{message.text}</p>
      {children ? <div className="mt-2 flex flex-col items-start gap-2">{children}</div> : null}
    </Alert>
  );
}
