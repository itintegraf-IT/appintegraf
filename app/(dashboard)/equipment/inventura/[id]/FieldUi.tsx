"use client";

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleAlert, Circle, Package, XCircle } from "lucide-react";
import { fieldLineLabel, type FieldViewLine } from "@/lib/equipment/inventory-field-view";
import type { StatusTone } from "@/lib/equipment/inventory-status";
import { cn } from "@/lib/utils";
import { TERRAIN_OUTLINE, TerrainStatus } from "../../_components/TerrainScreen";
import { Alert, type AlertTone } from "../../_components/ui/Alert";
import { Badge } from "../../_components/ui/Badge";

/**
 * Společné prvky inventury skupiny (Task 14).
 *
 * Stejné prvky se kreslí v terénních panelech (práce v místnostech, paleta B, `terrain`) i v kancelářské
 * části (rozdíly, doklad, revize) v běžném tématu. Barvy jen z `--mj-*`: v terénu se vyhodnotí světle,
 * v kancelářské části podle tématu modulu (i tmavě).
 */

const TONE_ICON: Record<StatusTone, string> = {
  success: "text-[var(--mj-success)]",
  danger: "text-[var(--mj-danger)]",
  warning: "text-[var(--mj-warning)]",
  neutral: "text-[var(--mj-ink-muted)]",
};

/** Ikona stavu — stav se nikdy neukazuje jen barvou, vždy ikona + text. */
export function ToneIcon({ tone, className = "h-4 w-4" }: { tone: StatusTone; className?: string }) {
  const cls = cn(className, "shrink-0", TONE_ICON[tone]);
  if (tone === "success") return <CheckCircle2 className={cls} aria-hidden />;
  if (tone === "danger") return <XCircle className={cls} aria-hidden />;
  if (tone === "warning") return <AlertTriangle className={cls} aria-hidden />;
  return <Circle className={cls} aria-hidden />;
}

export type FieldMessage = { tone: "success" | "warning" | "info" | "error"; text: string };

const ALERT_TONE: Record<FieldMessage["tone"], AlertTone> = {
  success: "success",
  warning: "warning",
  info: "info",
  error: "danger",
};

/**
 * Hláška (nad kamerou, v dialogu, na detailu inventarizace): chyba jako `alert`, ostatní `status`.
 * - `terrain`: stavové hlášení terénu (linka 2 px, plné kolečko, text 15 px tučně), jako Sken.
 * - jinak hlášení sady (`Alert`); chyba má navíc nadpis „Chyba“ (ikona i slovo, ne jen barva).
 */
export function StatusMessage({
  message,
  children,
  terrain = false,
}: {
  message: FieldMessage;
  children?: ReactNode;
  terrain?: boolean;
}) {
  const body = (
    <>
      <p className="m-0">{message.text}</p>
      {children ? <div className="mt-2 flex flex-col items-start gap-2">{children}</div> : null}
    </>
  );
  if (terrain) return <TerrainStatus tone={message.tone}>{body}</TerrainStatus>;
  return <Alert tone={ALERT_TONE[message.tone]}>{body}</Alert>;
}

/** Fotka položky (náhled), bez fotky ikona. */
export function LinePhoto({ url, size = "h-14 w-14" }: { url: string | null; size?: string }) {
  if (!url) {
    return (
      <div
        className={cn(
          size,
          "box-border flex shrink-0 items-center justify-center rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line-strong)] bg-[var(--mj-surface-sunken)] text-[var(--mj-ink-muted)]",
        )}
      >
        <Package className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      loading="lazy"
      className={cn(size, "shrink-0 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line-strong)] object-cover")}
    />
  );
}

/** Stav řádku: štítek sady s českým popiskem; v terénu plný (paleta B, „Chybí“ červeně), jinak jemný. */
export function LineStatus({
  line,
  terrain = false,
}: {
  line: Pick<FieldViewLine, "status" | "foundMethod">;
  terrain?: boolean;
}) {
  const status = fieldLineLabel(line);
  return (
    <Badge tone={status.tone} solid={terrain}>
      {status.label}
    </Badge>
  );
}

/** Počet u počítané položky: „Počet 3 / 5 ks“ (zjištěno / evidováno). */
export function countText(line: Pick<FieldViewLine, "countedQty" | "expectedQty">): string | null {
  if (line.expectedQty == null && line.countedQty == null) return null;
  const counted = line.countedQty == null ? "?" : String(line.countedQty);
  return `Počet ${counted} / ${line.expectedQty ?? "?"} ks`;
}

/**
 * Řádek položky: fotka, název, inventární číslo, stav, volitelné doplňky a akce.
 * - `terrain` (vzor `tb-row`): název 16 px, linka nad řádkem v `--mj-line-strong`, plné štítky.
 * - kancelářský řádek: název 14 px; oddělovače kreslí seznam (`divide-y`).
 */
export function FieldLineRow({
  line,
  detail,
  actions,
  terrain = false,
}: {
  line: FieldViewLine;
  detail?: ReactNode;
  actions?: ReactNode;
  terrain?: boolean;
}) {
  const count = line.isCounted ? countText(line) : null;
  return (
    <li className={cn("flex gap-3 py-3", terrain && "border-t border-[color:var(--mj-line-strong)]")}>
      <LinePhoto url={line.photoUrl} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p
          className={cn(
            "m-0 font-bold break-words text-[var(--mj-ink)]",
            terrain ? "text-[16px] leading-[21px]" : "text-[14px] leading-5",
          )}
        >
          {line.name}
        </p>
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--mj-ink-muted)]">
          {line.assetTag ? (
            <span
              className={cn(
                "font-mono",
                terrain ? "text-[14px] leading-[18px] font-bold text-[var(--mj-ink)]" : "text-[12px] leading-4",
              )}
            >
              {line.assetTag}
            </span>
          ) : null}
          <LineStatus line={line} terrain={terrain} />
          {count ? (
            <span className={cn("tabular-nums", terrain ? "text-[14px] leading-[19px]" : "text-[12px] leading-4")}>
              {count}
            </span>
          ) : null}
        </p>
        {detail}
        {actions ? <div className="flex flex-wrap gap-2 pt-1">{actions}</div> : null}
      </div>
    </li>
  );
}

/** Evidovaná a zjištěná místnost, když se liší (nalezeno jinde, navíc, nalezeno bez místnosti). */
export function LineRooms({ line, terrain = false }: { line: FieldViewLine; terrain?: boolean }) {
  if (line.status === "missing" || line.foundRoomId == null || line.foundRoomId === line.expectedRoomId) return null;
  return (
    <p className={cn("m-0 text-[var(--mj-ink-muted)]", terrain ? "text-[14px] leading-[19px]" : "text-[12px] leading-4")}>
      Evidováno: {line.expectedRoomName ?? "bez místnosti"} · Zjištěno: {line.foundRoomName ?? "bez místnosti"}
    </p>
  );
}

/** Pomocný text kancelářské části (vysvětlení pod rozdílem, doklad). */
export const OFFICE_HINT = "m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]";

/**
 * Menší obrysové tlačítko terénu (vzor `tb-btn--sm`: 44 px, 15 px) pro akce řádku a hlášení.
 * Ke `Button size="lg"` sady (výšku 48 px přepíše na 44 px).
 */
export const TERRAIN_ROW_BUTTON = cn("h-11 px-3.5 text-[15px] leading-5", TERRAIN_OUTLINE);

/** Chyba u akce (formulář, dialog): ikona + text v `--mj-danger`, ohlásí se jako `alert`. */
export function InlineError({ text, id, className }: { text: string; id?: string; className?: string }) {
  if (!text) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn("m-0 flex items-start gap-2 text-[14px] leading-5 font-bold text-[var(--mj-danger)]", className)}
    >
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** Původní třídy tlačítek jen pro Nastavení (vlna 3): viz `legacy-button-classes.ts`. */
export { primaryButton, secondaryButton } from "./legacy-button-classes";
