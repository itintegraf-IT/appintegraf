"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Rozvržení formulářů položky (`/equipment/add`, `/equipment/[id]/edit`) podle artboardu Formular.
 *
 * - `FormHeader`: odkaz Zpět nad nadpisem (jako detail položky), nadpis h1 a podtitulek.
 * - `FormSection`: karta s linkou (`--mj-line`, rohy 8 px), nadpis sekce h2 vlevo a pole vpravo
 *   ve dvou sloupcích; na úzké obrazovce pod sebou.
 * - `FormActions`: lišta akcí dole (lepí se ke spodnímu okraji okna), Zrušit vlevo od hlavní akce.
 *   Lišta nesmí zakrýt pole s fokusem (WCAG 2.2, 2.4.11): formulář dostane `FORM_FOCUS_CLEARANCE`
 *   (`scroll-margin-bottom` větší než lišta) a lišta navíc po každém fokusu ve formuláři zkontroluje,
 *   jestli prvek neskončil pod ní, a případně stránku posune (`focusOverlap`). Pojistka platí i pro
 *   fokus, který přesune kód (DateInput `onInvalid`, Select při neplatném odeslání).
 *
 * Vzhled jen z proměnných `--mj-*`, žádné `dark:` ani barvy palety.
 */

/** Šířka obsahu formuláře (artboard: 1040 px včetně okrajů). */
export const FORM_WIDTH = "mx-auto w-full max-w-[976px]";

/** Mřížka polí sekce: dva sloupce od `sm`, pole přes celou šířku `sm:col-span-2`. */
export const FIELD_GRID = "grid gap-5 sm:grid-cols-2";

/**
 * Na formulář s `FormActions`: každý prvek, na který jde fokus, má dole `scroll-margin` 96 px
 * (lišta 62 px = 36 px tlačítko + 2 × 12 px odsazení + 2 × 1 px linka, a mezera 34 px), takže ho
 * prohlížeč při posunu na fokus (Tab i `focus()`) nenechá pod lištou. Spouštěč `Select`
 * (`role="combobox"`) je `<button>`, pole `DateInput` je `<input>`: obojí selektor zahrnuje.
 */
export const FORM_FOCUS_CLEARANCE = "[&_:is(input,textarea,select,button,a)]:scroll-mb-24";

/** Mezera (px) mezi prvkem s fokusem a horní hranou lišty akcí. */
export const FOCUS_GAP_PX = 16;

/**
 * O kolik px posunout stránku dolů, aby prvek s fokusem (`target`) skončil aspoň `gap` nad horní hranou
 * lišty (`bar`). 0, když prvek lištu nepřekrývá (je nad ní, nebo je lišta až pod ním ve svém místě).
 */
export function focusOverlap(
  target: Pick<DOMRect, "top" | "bottom">,
  bar: Pick<DOMRect, "top" | "bottom">,
  gap = FOCUS_GAP_PX,
): number {
  if (target.top >= bar.bottom) return 0;
  return Math.max(0, Math.ceil(target.bottom + gap - bar.top));
}

/** Nejbližší posouvatelný předek (jinak dokument). */
function scrollParent(el: HTMLElement): Element {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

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
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = ref.current;
    const form = bar?.closest("form");
    if (!bar || !form) return;
    let frame = 0;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || bar.contains(target)) return;
      cancelAnimationFrame(frame);
      // Až po posunu prohlížeče (Tab, focus()), aby se nescrollovalo dvakrát.
      frame = requestAnimationFrame(() => {
        const delta = focusOverlap(target.getBoundingClientRect(), bar.getBoundingClientRect());
        if (delta > 0) scrollParent(target).scrollBy({ top: delta });
      });
    };
    form.addEventListener("focusin", onFocusIn);
    return () => {
      cancelAnimationFrame(frame);
      form.removeEventListener("focusin", onFocusIn);
    };
  }, []);

  return (
    <div
      ref={ref}
      data-form-actions=""
      className="sticky bottom-0 z-10 flex flex-wrap justify-end gap-2 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-3">
      {children}
    </div>
  );
}
