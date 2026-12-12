import { CircleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Stavový štítek (vzor `ig-badge`; plná varianta `tb-badge` z terénních vzorů).
 *
 * - Výchozí vzhled: jemné pozadí `--mj-*-soft`, text ve stavové barvě a tečka.
 * - `tone="danger"` má místo tečky ikonu, aby barva nebyla jediný nositel významu.
 * - `solid` je pro terénní obrazovky (paleta B, vzor `tb-badge`): plné pozadí stavové barvy a text
 *   `--mj-surface-raised` (v terénu bílá); terén je vždy světlý. `danger` („Chybí“) má primární
 *   červenou s `--mj-on-primary` jako `tb-badge--miss`.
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
  neutral: "bg-[var(--mj-ink-muted)] text-[var(--mj-surface-raised)]",
  success: "bg-[var(--mj-success)] text-[var(--mj-surface-raised)]",
  warning: "bg-[var(--mj-warning)] text-[var(--mj-surface-raised)]",
  // „Chybí“ v terénu: primární červená #D00016 s bílým textem (tb-badge--miss), jediná červená palety B.
  danger: "bg-[var(--mj-primary)] text-[var(--mj-on-primary)]",
  info: "bg-[var(--mj-info)] text-[var(--mj-surface-raised)]",
};

/** Ostatní atributy spanu (`id`, `title`, `aria-*`, `data-*`) se předají. */
export type BadgeProps = Omit<ComponentProps<"span">, "children"> & {
  tone: BadgeTone;
  solid?: boolean;
  children: ReactNode;
};

export function Badge({ tone, solid = false, children, className, ...rest }: BadgeProps) {
  return (
    <span
      {...rest}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-[var(--mj-radius-sm)] px-2 font-bold",
        solid
          ? cn("h-6 text-[13px] leading-4", SOLID[tone])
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
