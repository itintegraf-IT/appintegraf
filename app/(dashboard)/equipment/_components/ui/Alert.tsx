import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Hlášení (vzor `ig-alert`): okraj a ikona ve stavové barvě, text v `--mj-ink`.
 *
 * - Každý tón má ikonu. U `danger` je ikona i slovo povinné: bez `title` se doplní „Chyba“.
 * - `danger` má `role="alert"`, ostatní `role="status"`.
 */

export type AlertTone = "info" | "success" | "warning" | "danger";

const TONES: Record<AlertTone, { box: string; icon: LucideIcon }> = {
  info: { box: "bg-[var(--mj-info-soft)] text-[var(--mj-info)]", icon: Info },
  success: { box: "bg-[var(--mj-success-soft)] text-[var(--mj-success)]", icon: CircleCheck },
  warning: { box: "bg-[var(--mj-warning-soft)] text-[var(--mj-warning)]", icon: TriangleAlert },
  danger: { box: "bg-[var(--mj-danger-soft)] text-[var(--mj-danger)]", icon: CircleAlert },
};

export type AlertProps = {
  tone: AlertTone;
  title?: string;
  children?: ReactNode;
  className?: string;
};

export function Alert({ tone, title, children, className }: AlertProps) {
  const { box, icon: Icon } = TONES[tone];
  const heading = title ?? (tone === "danger" ? "Chyba" : undefined);
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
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
