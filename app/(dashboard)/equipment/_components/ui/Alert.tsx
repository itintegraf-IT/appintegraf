import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Hlášení (vzor `ig-alert`): okraj a ikona ve stavové barvě, text v `--mj-ink`.
 *
 * - Každý tón má ikonu. U `danger` je ikona i slovo povinné: bez `title` se doplní „Chyba“.
 * - Výchozí role: `danger` má `role="alert"`, ostatní `role="status"`; `role` jde přepsat
 *   (např. chyba ohlašovaná jako `role="status"`).
 * - Ostatní atributy divu (`ref`, `tabIndex`, `id`, `aria-*`, `data-*`) se předají, takže na hlášení
 *   jde přesunout fokus po neúspěšném odeslání (`ref` + `tabIndex={-1}`).
 */

export type AlertTone = "info" | "success" | "warning" | "danger";

const TONES: Record<AlertTone, { box: string; icon: LucideIcon }> = {
  info: { box: "bg-[var(--mj-info-soft)] text-[var(--mj-info)]", icon: Info },
  success: { box: "bg-[var(--mj-success-soft)] text-[var(--mj-success)]", icon: CircleCheck },
  warning: { box: "bg-[var(--mj-warning-soft)] text-[var(--mj-warning)]", icon: TriangleAlert },
  danger: { box: "bg-[var(--mj-danger-soft)] text-[var(--mj-danger)]", icon: CircleAlert },
};

export type AlertProps = Omit<ComponentProps<"div">, "title"> & {
  tone: AlertTone;
  title?: string;
  children?: ReactNode;
};

export function Alert({ tone, title, children, className, role, ...rest }: AlertProps) {
  const { box, icon: Icon } = TONES[tone];
  const heading = title ?? (tone === "danger" ? "Chyba" : undefined);
  return (
    <div
      {...rest}
      role={role ?? (tone === "danger" ? "alert" : "status")}
      className={cn(
        "flex gap-3 rounded-[var(--mj-radius-md)] border border-current px-4 py-3 text-[14px] leading-5",
        box,
        className,
      )}
    >
      <Icon size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 text-[var(--mj-ink)]">
        {heading ? <strong className="block font-bold text-[var(--mj-ink)]">{heading}</strong> : null}
        {children}
      </div>
    </div>
  );
}

/** Hláška akce (výsledek uložení, importu, kontroly): tón a hlavní text. */
export type AlertMessage = { tone: "success" | "warning" | "info" | "error"; text: string };

const MESSAGE_TONE: Record<AlertMessage["tone"], AlertTone> = {
  success: "success",
  warning: "warning",
  info: "info",
  error: "danger",
};

/**
 * Obsah hlášky: hlavní text v odstavci, volitelný doplněk (druhý řádek, akce) pod ním ve sloupci.
 * Sdílí ho `MessageAlert` i terénní hlášení inventury (`StatusMessage terrain`), aby obsah byl všude stejný.
 */
export function MessageBody({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <>
      <p className="m-0">{text}</p>
      {children ? <div className="mt-2 flex flex-col items-start gap-2">{children}</div> : null}
    </>
  );
}

/**
 * Hláška akce v hlášení sady: chyba (`error`) jako `role="alert"` s nadpisem „Chyba“, ostatní tóny
 * jako `role="status"`. Jediná implementace pro Nastavení (importy) i kancelářskou část inventury.
 */
export function MessageAlert({ message, children }: { message: AlertMessage; children?: ReactNode }) {
  return (
    <Alert tone={MESSAGE_TONE[message.tone]}>
      <MessageBody text={message.text}>{children}</MessageBody>
    </Alert>
  );
}
