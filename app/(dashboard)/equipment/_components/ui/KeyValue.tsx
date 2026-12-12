import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Seznam údajů klíč–hodnota (vzor `ig-kv`, písmo 14 px jako v artboardu Detail): vlasové linky mezi
 * řádky, hodnoty s `tabular-nums lining-nums`,
 * dlouhé hodnoty se zalomí kdekoliv (`overflow-wrap: anywhere`), řádek nerozbijí.
 */

export type KeyValueRow = { label: string; value: ReactNode };

export type KeyValueProps = {
  rows: KeyValueRow[];
  className?: string;
};

export function KeyValue({ rows, className }: KeyValueProps) {
  return (
    <dl className={cn("m-0 grid grid-cols-[max-content_minmax(0,1fr)] text-[14px] leading-[22px] text-[var(--mj-ink)]", className)}>
      {rows.map((row, i) => {
        const line = cn("m-0 border-t border-[color:var(--mj-line)] py-1.5", i === rows.length - 1 && "border-b");
        return (
          <Fragment key={`${row.label}-${i}`}>
            <dt className={cn(line, "pr-4 font-bold")}>{row.label}</dt>
            <dd className={cn(line, "min-w-0 tabular-nums lining-nums [overflow-wrap:anywhere]")}>{row.value}</dd>
          </Fragment>
        );
      })}
    </dl>
  );
}
