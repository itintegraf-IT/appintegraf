"use client";

import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Circle, Info, Package, XCircle } from "lucide-react";
import { fieldLineLabel, type FieldViewLine } from "@/lib/equipment/inventory-field-view";
import type { StatusTone } from "@/lib/equipment/inventory-status";

/** Ikona stavu řádku — stav se nikdy neukazuje jen barvou, vždy ikona + text. */
export function ToneIcon({ tone, className = "h-4 w-4" }: { tone: StatusTone; className?: string }) {
  const cls = `${className} shrink-0`;
  if (tone === "success") return <CheckCircle2 className={`${cls} text-(--success)`} aria-hidden />;
  if (tone === "danger") return <XCircle className={`${cls} text-primary dark:text-destructive`} aria-hidden />;
  if (tone === "warning") return <AlertTriangle className={cls} aria-hidden />;
  return <Circle className={`${cls} text-muted-foreground`} aria-hidden />;
}

export type FieldMessage = { tone: "success" | "warning" | "info" | "error"; text: string };

/** Hláška (nad kamerou, v dialogu): ikona + text, chyba jako `alert`. */
export function StatusMessage({ message, children }: { message: FieldMessage; children?: ReactNode }) {
  const isError = message.tone === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
        isError ? "border-primary/40 font-medium text-primary dark:text-destructive" : "border-border bg-card"
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      ) : message.tone === "success" ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-(--success)" aria-hidden />
      ) : message.tone === "warning" ? (
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      ) : (
        <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <p>{message.text}</p>
        {children}
      </div>
    </div>
  );
}

/** Fotka položky (náhled), bez fotky ikona. */
export function LinePhoto({ url, size = "h-14 w-14" }: { url: string | null; size?: string }) {
  if (!url) {
    return (
      <div className={`${size} flex shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground`}>
        <Package className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className={`${size} shrink-0 rounded-lg border border-border object-cover`} />
  );
}

/** Stav řádku: ikona + český popisek. */
export function LineStatus({ line }: { line: Pick<FieldViewLine, "status" | "foundMethod"> }) {
  const status = fieldLineLabel(line);
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <ToneIcon tone={status.tone} />
      {status.label}
    </span>
  );
}

/** Počet u počítané položky: „Počet 3 / 5 ks“ (zjištěno / evidováno). */
export function countText(line: Pick<FieldViewLine, "countedQty" | "expectedQty">): string | null {
  if (line.expectedQty == null && line.countedQty == null) return null;
  const counted = line.countedQty == null ? "?" : String(line.countedQty);
  return `Počet ${counted} / ${line.expectedQty ?? "?"} ks`;
}

/** Řádek položky: fotka, název, inventární číslo, stav, volitelné doplňky a akce. */
export function FieldLineRow({
  line,
  detail,
  actions,
}: {
  line: FieldViewLine;
  detail?: ReactNode;
  actions?: ReactNode;
}) {
  const count = line.isCounted ? countText(line) : null;
  return (
    <li className="flex gap-3 py-3">
      <LinePhoto url={line.photoUrl} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium leading-snug break-words">{line.name}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          {line.assetTag ? <span className="font-mono text-xs">{line.assetTag}</span> : null}
          <LineStatus line={line} />
          {count ? <span className="text-xs">{count}</span> : null}
        </p>
        {detail}
        {actions ? <div className="flex flex-wrap gap-2 pt-1">{actions}</div> : null}
      </div>
    </li>
  );
}

/** Evidovaná a zjištěná místnost, když se liší (nalezeno jinde, navíc, nalezeno bez místnosti). */
export function LineRooms({ line }: { line: FieldViewLine }) {
  if (line.status === "missing" || line.foundRoomId == null || line.foundRoomId === line.expectedRoomId) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Evidováno: {line.expectedRoomName ?? "bez místnosti"} · Zjištěno: {line.foundRoomName ?? "bez místnosti"}
    </p>
  );
}

export const secondaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";
export const primaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
