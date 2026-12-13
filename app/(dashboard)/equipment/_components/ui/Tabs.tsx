"use client";

import Link from "next/link";
import type { KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

/**
 * Záložky (`Tabs`, vzor `ig-tabs`) a podnavigace (`SubNav`, vzor `mj-subnav` z artboardů).
 *
 * Obě berou stejná data:
 * - položky s `href` jsou odkazy (`<nav>` + `aria-current="page"` u aktivní),
 * - položky bez `href` jsou hodnoty: `Tabs` je kreslí jako `role="tablist"` s `aria-selected`
 *   a roving tabindex (šipky, Home, End přesouvají fokus; Enter/mezerník vyberou), `SubNav`
 *   jako tlačítka s `aria-pressed`. Výběr hlásí `onSelect(value)`.
 *
 * Vybraná záložka je podtržená barvou hlavní akce (`--mj-action`: červená, v terénu modrá).
 *
 * Řada `Tabs` má `p-1 -m-1`: `overflow-x-auto` ořezává na hraně paddingu a fokus tématu (linka 2 px
 * s odsazením 2 px) potřebuje 4 px místa kolem záložky. Záporný okraj padding vyrovná, takže rozvržení
 * je stejné jako bez něj. **Volající nepřepisuje okraj přes `className` třídami `m-*` / `mx-*` / `my-*`**
 * (tailwind-merge by `-m-1` nahradil a řada by se posunula o 4 px). Odstup od okolí řešte na rodiči
 * (`gap`, `mt-*` rodiče) nebo jen směrem, který `-m-1` nepotřebuje vyrovnat (např. obal kolem `Tabs`).
 */

export type TabItem = {
  href?: string;
  value?: string;
  label: string;
  active: boolean;
  count?: number;
};

export type TabsProps = {
  items: TabItem[];
  ariaLabel: string;
  onSelect?: (value: string) => void;
  className?: string;
  /**
   * Hodnota `aria-current` aktivního odkazu (jen položky s `href`). Výchozí `"page"`; záložky uvnitř
   * stránky (např. Vybavení / Požadavky na Přehledu) dají `"true"`, protože „page“ patří navigaci modulu
   * a aktivní odkaz navigace se hledá jednoznačně (`nav a[aria-current="page"]`).
   */
  linkCurrent?: "page" | "true";
};

/** Klíč položky: dvě záložky smí mít stejný `href` (Přehled na záložce Požadavky vede obě na `/equipment`). */
export const itemKey = (item: TabItem, i: number) => `${item.href ?? item.value ?? item.label}-${i}`;

function Count({ value }: { value: number }) {
  return (
    <span className="ml-1.5 rounded-[var(--mj-radius-sm)] bg-[var(--mj-surface-sunken)] px-1.5 text-[12px] leading-4 font-bold tabular-nums text-[var(--mj-ink-muted)]">
      {value}
    </span>
  );
}

/**
 * Řada záložek:
 * - Spodní linka je pozadí (gradient 1 px), ne okraj ani stín: podtržení vybrané záložky (border-b 3 px)
 *   ji překryje.
 * - Řada má `overflow-x-auto` (úzké obrazovky), které ořezává na hraně paddingu. Fokus tématu (2 px linka
 *   s odsazením 2 px) proto potřebuje 4 px místa: `p-1`, vyrovnané `-m-1`, takže rozvržení zůstane
 *   stejné. Linka se kreslí jen v obsahové oblasti (`bg-origin-content bg-clip-content`), sedí tedy
 *   pod záložkami a má šířku jako dřív.
 */
const TABS_ROW =
  "-m-1 flex gap-6 overflow-x-auto overflow-y-hidden p-1 " +
  "bg-[linear-gradient(var(--mj-line),var(--mj-line))] bg-[length:100%_1px] bg-bottom bg-no-repeat bg-origin-content bg-clip-content";

function tabClasses(active: boolean) {
  return cn(
    "inline-flex cursor-pointer items-center whitespace-nowrap border-0 border-b-[3px] border-solid bg-transparent px-0 py-3",
    "text-[14px] leading-5 font-bold no-underline hover:text-[var(--mj-ink)]",
    active
      ? "border-[color:var(--mj-action,var(--mj-primary))] text-[var(--mj-ink)]"
      : "border-transparent text-[var(--mj-ink-muted)]",
  );
}

/**
 * Index záložky, na kterou má přejít fokus po klávese (`null` = klávesa se nezpracuje).
 * Šipky vlevo/vpravo s přetečením, Home na první, End na poslední.
 */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count <= 0 || current < 0 || current >= count) return null;
  if (key === "ArrowRight") return (current + 1) % count;
  if (key === "ArrowLeft") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

type TablistKeyEvent = Pick<KeyboardEvent<HTMLElement>, "key" | "target" | "currentTarget" | "preventDefault">;

/**
 * Šipky / Home / End přesouvají fokus a roving tabindex mezi záložkami (manuální aktivace:
 * vybírá se až Enterem nebo mezerníkem, tj. kliknutím na tlačítko). Ostatní klávesy (Tab, Enter)
 * nechá prohlížeči.
 */
export function handleTablistKeyDown(event: TablistKeyEvent) {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'));
  const next = nextTabIndex(event.key, tabs.indexOf(event.target as HTMLButtonElement), tabs.length);
  if (next === null) return;
  event.preventDefault();
  tabs.forEach((tab, i) => (tab.tabIndex = i === next ? 0 : -1));
  tabs[next].focus();
}

export function Tabs({ items, ariaLabel, onSelect, className, linkCurrent = "page" }: TabsProps) {
  const asLinks = items.some((item) => item.href !== undefined);

  if (asLinks) {
    return (
      <nav aria-label={ariaLabel} className={cn(TABS_ROW, className)}>
        {items.map((item, i) => (
          <Link
            key={itemKey(item, i)}
            href={item.href ?? "#"}
            aria-current={item.active ? linkCurrent : undefined}
            className={tabClasses(item.active)}
          >
            {item.label}
            {item.count !== undefined ? <Count value={item.count} /> : null}
          </Link>
        ))}
      </nav>
    );
  }

  const hasActive = items.some((item) => item.active);
  return (
    <div role="tablist" aria-label={ariaLabel} onKeyDown={handleTablistKeyDown} className={cn(TABS_ROW, className)}>
      {items.map((item, i) => (
        <button
          key={itemKey(item, i)}
          type="button"
          role="tab"
          aria-selected={item.active}
          tabIndex={item.active || (!hasActive && i === 0) ? 0 : -1}
          onClick={() => item.value !== undefined && onSelect?.(item.value)}
          className={tabClasses(item.active)}
        >
          {item.label}
          {item.count !== undefined ? <Count value={item.count} /> : null}
        </button>
      ))}
    </div>
  );
}

function subNavClasses(active: boolean) {
  return cn(
    "inline-flex h-8 cursor-pointer items-center whitespace-nowrap rounded-[var(--mj-radius-md)] border-0 px-3",
    "text-[13px] leading-[18px] font-bold no-underline hover:bg-[var(--mj-surface-sunken)] hover:text-[var(--mj-ink)]",
    active ? "bg-[var(--mj-surface-sunken)] text-[var(--mj-ink)]" : "bg-transparent text-[var(--mj-ink-muted)]",
  );
}

/** Podnavigace sekce (např. Evidence: Přehled, Skladem, Místnosti…), stejná data jako `Tabs`. */
export function SubNav({ items, ariaLabel, onSelect, className }: TabsProps) {
  return (
    <nav aria-label={ariaLabel} className={cn("flex flex-wrap gap-1", className)}>
      {items.map((item, i) =>
        item.href !== undefined ? (
          <Link
            key={itemKey(item, i)}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={subNavClasses(item.active)}
          >
            {item.label}
            {item.count !== undefined ? <Count value={item.count} /> : null}
          </Link>
        ) : (
          <button
            key={itemKey(item, i)}
            type="button"
            aria-pressed={item.active}
            onClick={() => item.value !== undefined && onSelect?.(item.value)}
            className={subNavClasses(item.active)}
          >
            {item.label}
            {item.count !== undefined ? <Count value={item.count} /> : null}
          </button>
        ),
      )}
    </nav>
  );
}
