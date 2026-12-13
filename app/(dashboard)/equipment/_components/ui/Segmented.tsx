import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Segmentový přepínač (vzor `mj-seg` z artboardu Main): rychlé filtry přehledu a přepínač Seznam / Karty.
 *
 * - Položky s `href` jsou odkazy, aktivní nese `aria-current="true"` (filtr, ne stránka: `"page"` patří
 *   navigaci modulu, aby se aktivní odkaz navigace dal najít jednoznačně).
 * - Položky bez `href` jsou tlačítka s `aria-pressed`; výběr hlásí `onSelect(value)`.
 * - Obal je `role="group"` s `aria-label`.
 * - Aktivní položka je neutrální, ne červená: plné pozadí `--mj-ink`, text `--mj-surface-raised`
 *   (v tmavém režimu se obě proměnné prohodí, kontrast zůstává).
 */

export type SegmentedItem = {
  href?: string;
  value?: string;
  label: string;
  active: boolean;
  icon?: ReactNode;
};

export type SegmentedProps = {
  items: SegmentedItem[];
  ariaLabel: string;
  onSelect?: (value: string) => void;
  className?: string;
};

export function segmentClasses(active: boolean) {
  return cn(
    "inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[3px] border-0 px-2.5",
    "text-[13px] leading-[18px] font-bold no-underline [&_svg]:shrink-0",
    active
      ? "bg-[var(--mj-ink)] text-[var(--mj-surface-raised)]"
      : "bg-transparent text-[var(--mj-ink-muted)] hover:bg-[var(--mj-surface-sunken)] hover:text-[var(--mj-ink)]",
  );
}

export function Segmented({ items, ariaLabel, onSelect, className }: SegmentedProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex max-w-full flex-wrap gap-0.5 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-0.5",
        className,
      )}
    >
      {items.map((item, i) =>
        item.href !== undefined ? (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? "true" : undefined}
            className={segmentClasses(item.active)}
          >
            {item.icon}
            {item.label}
          </Link>
        ) : (
          <button
            key={item.value ?? `${item.label}-${i}`}
            type="button"
            aria-pressed={item.active}
            onClick={() => item.value !== undefined && onSelect?.(item.value)}
            className={segmentClasses(item.active)}
          >
            {item.icon}
            {item.label}
          </button>
        ),
      )}
    </div>
  );
}
