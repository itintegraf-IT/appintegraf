import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Karta (vzor `ig-card`): linka `--mj-line` místo stínu, rohy 8 px, nadpis h2 (písmo nadpisů a
 * `lining-nums` dodá téma pro h1–h3).
 */

export type CardProps = {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function Card({ title, actions, children, className }: CardProps) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)]",
        className,
      )}
    >
      {title || actions ? (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          {title ? <h2 className="m-0 text-[17px] leading-6 font-bold text-[var(--mj-ink)]">{title}</h2> : <span />}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
