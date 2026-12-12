import { Children, isValidElement, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Tabulka sady modulu Majetek (vzor `ig-table` z design systému Integraf).
 *
 * - `Table` kreslí obal s linkou a rohy 8 px (`overflow-x-auto` pro úzké obrazovky) a `<table>` na plnou šířku.
 *   `dense` zhustí všechny buňky (vzor `ig-table--dense`), buňka to pozná přes `data-dense` na tabulce.
 *   `wrapClassName` jde na obal, `className` a ostatní atributy na `<table>`.
 * - `TH` / `TD` s `numeric` zarovnají vpravo s `tabular-nums` (částky, počty, data).
 * - `TD` s `truncate` zkrátí text na jeden řádek se třemi tečkami a dá `title` s plným textem
 *   (složeným i z vnořených prvků; vlastní `title` má přednost). Buňka má `max-w-0`, šířku sloupce tedy
 *   určí ostatní sloupce nebo šířka nastavená v hlavičce (`style={{ width }}` / třída na `TH`).
 * - `TR` zvýrazní buňky `td` pod myší (řádek hlavičky má jen `th`, ten se nemění) a s `aria-selected="true"`
 *   dostane podbarvení vybraného řádku.
 * - Barvy jen z `--mj-*`, žádné `dark:` ani stín.
 */

export type TableProps = ComponentProps<"table"> & { dense?: boolean; wrapClassName?: string };

export function Table({ dense, className, wrapClassName, ...rest }: TableProps) {
  return (
    <div
      className={cn(
        "overflow-x-auto rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)]",
        wrapClassName,
      )}
    >
      <table
        data-dense={dense ? "true" : undefined}
        className={cn(
          "group/table w-full border-collapse text-[14px] leading-5 text-[var(--mj-ink)]",
          className,
        )}
        {...rest}
      />
    </div>
  );
}

export function THead({ className, ...rest }: ComponentProps<"thead">) {
  return <thead className={className} {...rest} />;
}

export function TBody({ className, ...rest }: ComponentProps<"tbody">) {
  return <tbody className={className} {...rest} />;
}

export function TR({ className, ...rest }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn(
        "hover:[&>td]:bg-[var(--mj-surface)] aria-selected:[&>td]:bg-[var(--mj-primary-soft)]",
        className,
      )}
      {...rest}
    />
  );
}

export type THProps = ComponentProps<"th"> & { numeric?: boolean };

export function TH({ numeric, className, scope = "col", ...rest }: THProps) {
  return (
    <th
      scope={scope}
      className={cn(
        "sticky top-0 whitespace-nowrap border-b border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] px-4 py-2",
        "text-[12px] leading-4 font-bold tracking-[0.04em] uppercase text-[var(--mj-ink-muted)]",
        numeric ? "text-right tabular-nums" : "text-left",
        className,
      )}
      {...rest}
    />
  );
}

/** Text z obsahu buňky pro `title` (řetězce a čísla i ve vnořených prvcích). */
export function textOf(node: ReactNode): string {
  let out = "";
  Children.forEach(node, (child) => {
    if (typeof child === "string" || typeof child === "number") out += String(child);
    else if (isValidElement<{ children?: ReactNode }>(child)) out += textOf(child.props.children);
  });
  return out;
}

export type TDProps = ComponentProps<"td"> & { numeric?: boolean; dense?: boolean; truncate?: boolean };

export function TD({ numeric, dense, truncate, className, title, children, ...rest }: TDProps) {
  const autoTitle = truncate && title === undefined ? textOf(children).replace(/\s+/g, " ").trim() : undefined;
  return (
    <td
      title={title ?? (autoTitle || undefined)}
      className={cn(
        "border-b border-[color:var(--mj-line)] px-4 align-middle [tr:last-child>&]:border-b-0",
        dense ? "py-1.5 text-[13px]" : "py-3 group-data-[dense=true]/table:py-1.5 group-data-[dense=true]/table:text-[13px]",
        numeric && "text-right tabular-nums lining-nums",
        truncate && "max-w-0 truncate",
        className,
      )}
      {...rest}
    >
      {children}
    </td>
  );
}
