import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { SETTINGS_NAV_GROUPS } from "./settings-nav";

/**
 * Rozvržení stránek Nastavení majetku podle artboardu Nastaveni (Task 15, vlna 3).
 *
 * - Vlevo menu nastavení (`<nav aria-label="Nastavení majetku">`) se skupinami Převzetí a data / Číselníky
 *   a přístupy / Tisk a upozornění; položky jsou přesně karty rozcestníku (`settings-nav.ts`). Aktivní stránka
 *   má `aria-current="page"` (nav menu nastavení je jiná navigace než navigace modulu).
 * - Vpravo obsah stránky. `wide` (náhledy importů, tabulky, dvousloupcové stránky) obsah nezužuje na 760 px.
 * - Na úzké obrazovce se menu zalomí nad obsah (flex-wrap jako artboard).
 * - Bez práva správce (`canAdmin`) se menu nevykreslí: jeho stránky jsou jen pro správce. Stránky Nastavení
 *   uživatele bez práva přesměrují už na serveru, takže jde jen o pojistku.
 *
 * Komponenta nemá stav ani hooky, vykreslí ji server stránka i klientská stránka (Import).
 * Barvy jen z `--mj-*`.
 */

export type SettingsShellProps = {
  /** `href` aktivní stránky (z `settings-nav.ts`); rozcestník a Fond QR nemají v menu položku. */
  active: string;
  canAdmin: boolean;
  wide?: boolean;
  children: ReactNode;
};

const LINK =
  "flex min-h-9 items-center rounded-[var(--mj-radius-md)] px-3 text-[14px] leading-5 font-bold no-underline " +
  "text-[var(--mj-ink-muted)] hover:bg-[var(--mj-surface-sunken)] hover:text-[var(--mj-ink)]";
const LINK_CURRENT =
  "bg-[var(--mj-surface-raised)] text-[var(--mj-ink)] shadow-[inset_0_0_0_1px_var(--mj-line)] hover:bg-[var(--mj-surface-raised)]";

export function SettingsShell({ active, canAdmin, wide = false, children }: SettingsShellProps) {
  const content = (
    <div className={cn("flex min-w-0 flex-[999_1_560px] flex-col gap-6", !wide && "max-w-[760px]")}>{children}</div>
  );
  if (!canAdmin) return <div className="flex min-w-0 flex-col gap-6">{content}</div>;

  return (
    <div className="flex flex-wrap items-start gap-10">
      <aside className="max-w-[260px] min-w-0 flex-[1_1_240px]">
        <div className="px-3 pb-2 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-extrabold lining-nums text-[var(--mj-ink)]">
          Nastavení majetku
        </div>
        <nav aria-label="Nastavení majetku" className="flex flex-col gap-0.5">
          {SETTINGS_NAV_GROUPS.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <div className="px-3 pt-3.5 pb-1 text-[11px] leading-4 font-bold tracking-[0.06em] uppercase text-[var(--mj-ink-muted)]">
                {group.label}
              </div>
              {group.items.map((item) => {
                const current = item.href === active;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(LINK, current && LINK_CURRENT)}
                  >
                    {item.title}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      {content}
    </div>
  );
}

/**
 * Hlavička stránky nastavení (artboard Nastaveni): drobečková cesta jako prostý text (ne odkaz), nadpis h1,
 * podtitulek a vpravo akce stránky (odkaz Zpět ve stejné podobě a se stejným cílem jako dnes).
 */
export function SettingsPageHeader({
  crumb,
  title,
  subtitle,
  actions,
}: {
  /** Název stránky v menu; bez něj (rozcestník) se cesta nevypíše. */
  crumb?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {crumb ? (
          <span className="text-[13px] leading-[18px] text-[var(--mj-ink-muted)]">Nastavení majetku / {crumb}</span>
        ) : null}
        <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)] [overflow-wrap:anywhere]">{title}</h1>
        {subtitle ? (
          <p className="m-0 max-w-[80ch] text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Nadpis sekce uvnitř karty / náhledu (h2 jako dnes, písmo sady). */
export const SECTION_HEADING =
  "m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]";

/** Drobný doprovodný text (popisy sekcí, poznámky). */
export const MUTED_TEXT = "m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]";

/** Běžný text odstavce v kartě. */
export const BODY_TEXT = "m-0 text-[14px] leading-5 text-[var(--mj-ink)]";

/** Zaškrtávátko 20 px (dotykový cíl jako dnes) v barvě textu. */
export const CHECKBOX = "h-5 w-5 shrink-0 cursor-pointer accent-[var(--mj-ink)] disabled:cursor-not-allowed";

/** Odkaz v textu / tabulce (inventární číslo na detail položky). */
export const TEXT_LINK = "text-[var(--mj-primary-text)] no-underline hover:underline";

/** Hodnota v neproporcionálním písmu (inventární čísla řady). */
export const MONO = "font-mono text-[15px] tabular-nums";

/** Chyba zadání u pole bez vlastní role (jako dřív): ikona + text v `--mj-danger`. */
export const INLINE_ERROR = "m-0 flex items-start gap-2 text-[14px] leading-5 font-bold text-[var(--mj-danger)]";
