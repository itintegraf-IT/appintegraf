import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Stavový štítek (vzor `ig-badge`; plná varianta `tb-badge` z terénních vzorů).
 *
 * - Výchozí vzhled: jemné pozadí `--mj-*-soft`, text ve stavové barvě a tečka.
 * - `tone="danger"` má místo tečky ikonu, aby barva nebyla jediný nositel významu.
 * - `solid` je pro terénní obrazovky (paleta B): plné pozadí stavové barvy. Text má barvu
 *   `--mj-surface-raised` (v terénu bílá); terén je vždy světlý.
 */

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const SOFT: Record<BadgeTone, string> = {
  neutral: "bg-[var(--mj-surface-sunken)] text-[var(--mj-ink)]",
  success: "bg-[var(--mj-success-soft)] text-[var(--mj-success)]",
  warning: "bg-[var(--mj-warning-soft)] text-[var(--mj-warning)]",
  danger: "bg-[var(--mj-danger-soft)] text-[var(--mj-danger)]",
  info: "bg-[var(--mj-info-soft)] text-[var(--mj-info)]",
};

const SOLID: Record<BadgeTone, string> = {
  neutral: "bg-[var(--mj-ink-muted)]",
  success: "bg-[var(--mj-success)]",
  warning: "bg-[var(--mj-warning)]",
  danger: "bg-[var(--mj-danger)]",
  info: "bg-[var(--mj-info)]",
};

export type BadgeProps = {
  tone: BadgeTone;
  solid?: boolean;
  children: ReactNode;
  className?: string;
  title?: string;
};

export function Badge({ tone, solid = false, children, className, title }: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-[var(--mj-radius-sm)] px-2 font-bold",
        solid
          ? cn("h-6 text-[13px] leading-4 text-[var(--mj-surface-raised)]", SOLID[tone])
          : cn("h-[22px] text-[12px] leading-4", SOFT[tone]),
        className,
      )}
    >
      {tone === "danger" ? (
        <CircleAlert size={16} strokeWidth={2} aria-hidden="true" className="-ml-0.5 shrink-0" />
      ) : (
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
