"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { ScanLine, SlidersHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";

import { buildModuleNav, resolveModuleNavActive } from "./module-nav";
import { buttonClasses } from "./ui/Button";
import { SubNav } from "./ui/Tabs";

type Props = {
  canAdmin?: boolean;
  /** Správa evidence — vidí Inventarizaci (založení, schválení, uzavření). */
  canManageRegister?: boolean;
  /** Vidí Požadavky (stejně jako přepínač na Přehledu); layout počítá přes `canSeeEquipmentRequests`. */
  canSeeRequests?: boolean;
};

/**
 * Navigace modulu Majetek podle artboardu Main:
 * - horní lišta: název modulu, sekce (Evidence / Pohyby / Inventura / Reporty), vpravo Skenovat a ikona
 *   Nastavení (jen správce),
 * - pod ní podnavigace aktivní sekce (`SubNav` ze sady), pokud má sekce víc položek.
 *
 * Úzký displej pod `sm` (R25), jen třídami `max-sm:` (od `sm` výše je lišta beze změny):
 * - řádek 1: „Majetek“ vlevo, vpravo Skenovat jako ikonové tlačítko 44 px (aria-label, title) a Nastavení,
 * - řádek 2: sekce v jednom vodorovně posuvném řádku (`order-last` + `basis-full` je zalomí pod řádek 1),
 * - podnavigace také vodorovně posuvná bez zalamování,
 * - aktivní odkazy se při mountu posunou do viditelné oblasti (`scrollActiveNavIntoView`).
 *
 * Odkazy a viditelnost podle oprávnění skládá `buildModuleNav`, zvýraznění `resolveModuleNavActive`.
 * Celá navigace se netiskne (`print:hidden`); na stránkách tištěných protokolů se nevykreslí vůbec.
 */
export function EquipmentModuleNav({ canAdmin = false, canManageRegister = false, canSeeRequests = false }: Props) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const rootRef = useRef<HTMLDivElement>(null);

  // Jen při mountu (layout modulu navigaci mezi stránkami nepřemountuje), ne při každém renderu.
  useEffect(() => {
    scrollActiveNavIntoView(rootRef.current);
  }, []);

  if (pathname.startsWith("/equipment/protokol")) {
    return null;
  }

  const nav = buildModuleNav({ canAdmin, canManageRegister, canSeeRequests });
  const active = resolveModuleNavActive(pathname, searchParams, { canSeeRequests });
  const activeSection = nav.sections.find((s) => s.id === active.section);

  return (
    <div ref={rootRef} className="mb-6 flex flex-col gap-5 print:hidden">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-[color:var(--mj-line)] max-sm:gap-x-2 max-sm:gap-y-0">
        <span className="border-r border-[color:var(--mj-line)] pr-6 [font-family:var(--mj-font-heading)] text-[17px] leading-[56px] font-extrabold lining-nums text-[var(--mj-ink)] max-sm:flex-1 max-sm:border-r-0 max-sm:pr-0 max-sm:leading-[48px]">
          Majetek
        </span>
        {/* overflow-x-auto ořezává na hraně paddingu: p-1 (vyrovnané -m-1) dává místo fokusu tématu (2 px + 2 px).
            Pod sm: order-last + basis-full = vlastní druhý řádek; -m-1 se nepřepisuje (flex-1 dorovná šířku). */}
        <nav
          aria-label="Navigace modulu Majetek"
          className="-m-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1 max-sm:order-last max-sm:basis-full"
        >
          {nav.sections.map((s) => {
            const current = s.id === active.section;
            return (
              <Link
                key={s.id}
                href={s.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "box-border flex h-14 items-center whitespace-nowrap border-0 border-b-[3px] border-solid px-3 max-sm:h-12",
                  "text-[14px] leading-5 font-bold no-underline hover:text-[var(--mj-ink)]",
                  current
                    ? "border-[color:var(--mj-primary)] text-[var(--mj-ink)]"
                    : "border-transparent text-[var(--mj-ink-muted)]",
                )}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 py-2">
          {/* Pod sm ikonové tlačítko 44 × 44 px (vstup do terénu, dotykový cíl): text se skryje, název dává aria-label (stejný jako viditelný text od sm). */}
          <Link
            href={nav.scanHref}
            aria-label="Skenovat"
            title="Skenovat"
            aria-current={active.scan ? "page" : undefined}
            className={buttonClasses(
              { variant: "secondary" },
              cn("max-sm:h-11 max-sm:w-11 max-sm:px-0", active.scan && "bg-[var(--mj-surface-sunken)]"),
            )}
          >
            <ScanLine className="h-4 w-4" aria-hidden />
            <span className="max-sm:hidden">Skenovat</span>
          </Link>
          {nav.settingsHref ? (
            <Link
              href={nav.settingsHref}
              aria-label="Nastavení modulu"
              title="Nastavení"
              aria-current={active.settings ? "page" : undefined}
              className={buttonClasses(
                { variant: "ghost" },
                cn("w-9 px-0", active.settings && "bg-[var(--mj-surface-sunken)]"),
              )}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
      {activeSection && activeSection.subnav.length > 1 ? (
        <SubNav
          ariaLabel={activeSection.label}
          items={activeSection.subnav.map((item) => ({ ...item, active: item.href === active.item }))}
          // Pod sm jeden posuvný řádek; overflow ořezává na paddingu, p-1 (vyrovnané -m-1) dává místo fokusu.
          className="max-sm:-m-1 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:p-1"
        />
      ) : null}
    </div>
  );
}

/**
 * Posune aktivní odkazy navigace (sekce i podnavigace) do viditelné oblasti jejich posuvného řádku.
 * Volá se jen pro odkaz vodorovně oříznutý řádkem (pod `sm`). Celý viditelný odkaz (od `sm` výše vždy)
 * se nechá být: `scrollIntoView` by jinak mohlo posunout stránku svisle, kdyby navigace při načtení
 * nebyla vidět (např. obnovená pozice posunu po reloadu).
 */
export function scrollActiveNavIntoView(root: ParentNode | null) {
  root?.querySelectorAll<HTMLElement>('nav a[aria-current="page"]').forEach((el) => {
    const row = el.parentElement;
    if (!row) return;
    const item = el.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (item.left >= box.left && item.right <= box.right) return;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}
