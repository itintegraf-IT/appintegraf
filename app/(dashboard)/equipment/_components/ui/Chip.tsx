import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Filtrovací čip (vzor `mj-chip` z artboardu Main): čárkovaný okraj, aktivní plný okraj v barvě textu.
 *
 * - Výchozí `type="button"`.
 * - `aria-pressed` se vyrenderuje jen při explicitním `active` (true/false); bez `active` je čip
 *   obyčejné tlačítko. Když je čip spouštěčem nabídky (předáte `aria-haspopup`), `aria-pressed`
 *   se vynechá a stav nabídky nese `aria-expanded` od volajícího.
 * - Zvolenou hodnotu filtru ukažte přes `ChipValue`.
 */

export type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  children: ReactNode;
};

export function Chip({ active, children, className, type = "button", ...rest }: ChipProps) {
  const isMenuTrigger = rest["aria-haspopup"] !== undefined && rest["aria-haspopup"] !== false;
  return (
    <button
      type={type}
      aria-pressed={isMenuTrigger || typeof active !== "boolean" ? undefined : active}
      data-active={active ? "true" : undefined}
      className={cn(
        "inline-flex h-[30px] max-w-full cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[var(--mj-radius-md)] border px-2.5",
        "bg-[var(--mj-surface-raised)] text-[13px] leading-[18px] font-bold text-[var(--mj-ink)] hover:bg-[var(--mj-surface-sunken)]",
        "disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0",
        active ? "border-solid border-[color:var(--mj-ink)]" : "border-dashed border-[color:var(--mj-line-strong)]",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Zvolená hodnota uvnitř čipu („Skupina | Nářadí“). */
export function ChipValue({ children }: { children: ReactNode }) {
  return (
    <span className="min-w-0 truncate border-l border-[color:var(--mj-line)] pl-1.5 font-normal text-[var(--mj-ink-muted)]">
      {children}
    </span>
  );
}
