import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Rozvržení formulářů položky (`/equipment/add`, `/equipment/[id]/edit`) podle artboardu Formular.
 *
 * - `FormHeader`: odkaz Zpět nad nadpisem (jako detail položky), nadpis h1 a podtitulek.
 * - `FormSection`: karta s linkou (`--mj-line`, rohy 8 px), nadpis sekce h2 vlevo a pole vpravo
 *   ve dvou sloupcích; na úzké obrazovce pod sebou.
 * - `FormActions`: lišta akcí dole (lepí se ke spodnímu okraji okna), Zrušit vlevo od hlavní akce.
 *   Lišta nesmí zakrýt pole s fokusem (WCAG 2.2, 2.4.11): dokud je na stránce, dostane dokument
 *   `scroll-padding-bottom` (`FORM_ACTIONS_CLEARANCE`). Prohlížeč pak při posunu na fokus (Tab i `focus()`
 *   z kódu, např. DateInput `onInvalid`) bere spodních 96 px okna jako zakrytých a pole posune nad lištu.
 *   `scroll-margin` na polích nestačí: Chromium ho při fokusu pole, které už je v okně, ignoruje.
 *
 * Vzhled jen z proměnných `--mj-*`, žádné `dark:` ani barvy palety.
 */

/** Šířka obsahu formuláře (artboard: 1040 px včetně okrajů). */
export const FORM_WIDTH = "mx-auto w-full max-w-[976px]";

/** Mřížka polí sekce: dva sloupce od `sm`, pole přes celou šířku `sm:col-span-2`. */
export const FIELD_GRID = "grid gap-5 sm:grid-cols-2";

/**
 * Na lištu akcí: `html:has(lišta)` dostane `scroll-padding-bottom` 96 px (lišta 62 px = tlačítko 36 px
 * + 2 × 12 px odsazení + 2 × 1 px linka, a mezera 34 px). Platí jen po dobu, kdy je lišta v DOM,
 * takže jiné stránky a moduly se nemění. Posouvá se dokument (`main` nemá vlastní `overflow`).
 */
export const FORM_ACTIONS_CLEARANCE = "[html:has(&)]:scroll-pb-24";

/** Nativní přepínač / zaškrtávátko v barvě textu (jako výběr v seznamu majetku). */
export const CHOICE = "h-4 w-4 shrink-0 cursor-pointer accent-[var(--mj-ink)]";

export function FormHeader({
  backHref,
  title,
  subtitle,
}: {
  backHref: string;
  title: string;
  subtitle: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Link
        href={backHref}
        className="inline-flex w-fit items-center gap-1 text-[13px] leading-[18px] text-[var(--mj-ink-muted)] no-underline hover:text-[var(--mj-ink)] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Zpět
      </Link>
      <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)] [overflow-wrap:anywhere]">{title}</h1>
      <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">{subtitle}</p>
    </div>
  );
}

export function FormSection({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section
      className={cn(
        "grid min-w-0 gap-x-8 gap-y-4 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)]",
        "lg:grid-cols-[200px_minmax(0,1fr)]",
        className,
      )}
    >
      <h2 className="m-0 [font-family:var(--mj-font-heading)] text-[15px] leading-[22px] font-bold lining-nums text-[var(--mj-ink)]">
        {title}
      </h2>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </section>
  );
}

/** Skupina polí s legendou uvnitř sekce (inventární číslo, sériová čísla kusů, účetní údaje). */
export function FormFieldset({
  legend,
  children,
  className,
  dashed = false,
}: {
  legend: string;
  children: ReactNode;
  className?: string;
  dashed?: boolean;
}) {
  return (
    <fieldset
      className={cn(
        "m-0 min-w-0 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] p-4",
        dashed && "border-dashed",
        className,
      )}
    >
      <legend className="px-1 text-[13px] leading-[18px] font-bold text-[var(--mj-ink)]">{legend}</legend>
      {children}
    </fieldset>
  );
}

export function FormActions({ children }: { children: ReactNode }) {
  return (
    <div
      data-form-actions=""
      className={cn(
        "sticky bottom-0 z-10 flex flex-wrap justify-end gap-2 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-3",
        FORM_ACTIONS_CLEARANCE,
      )}
    >
      {children}
    </div>
  );
}
