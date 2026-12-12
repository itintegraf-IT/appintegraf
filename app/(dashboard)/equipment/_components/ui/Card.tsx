import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Karta (vzor `ig-card`): linka `--mj-line` místo stínu, rohy 8 px, nadpis 17/24 v úrovni
 * `headingLevel` (výchozí h2). Písmo nadpisů a `lining-nums` nese nadpis sám, protože pravidlo
 * tématu pokrývá jen h1–h3. Ostatní atributy sekce (`id`, `aria-*`, `data-*`) se předají.
 */

export type CardProps = Omit<ComponentProps<"section">, "title"> & {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  headingLevel?: 2 | 3 | 4;
};

export function Card({ title, actions, children, className, headingLevel = 2, ...rest }: CardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      {...rest}
      className={cn(
        "min-w-0 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)]",
        className,
      )}
    >
      {title || actions ? (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          {title ? (
            <Heading className="m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]">
              {title}
            </Heading>
          ) : (
            <span />
          )}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
