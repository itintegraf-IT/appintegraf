"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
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
 * Odkazy a viditelnost podle oprávnění skládá `buildModuleNav`, zvýraznění `resolveModuleNavActive`.
 * Celá navigace se netiskne (`print:hidden`); na stránkách tištěných protokolů se nevykreslí vůbec.
 */
export function EquipmentModuleNav({ canAdmin = false, canManageRegister = false, canSeeRequests = false }: Props) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();

  if (pathname.startsWith("/equipment/protokol")) {
    return null;
  }

  const nav = buildModuleNav({ canAdmin, canManageRegister, canSeeRequests });
  const active = resolveModuleNavActive(pathname, searchParams, { canSeeRequests });
  const activeSection = nav.sections.find((s) => s.id === active.section);

  return (
    <div className="mb-6 flex flex-col gap-5 print:hidden">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-[color:var(--mj-line)]">
        <span className="border-r border-[color:var(--mj-line)] pr-6 [font-family:var(--mj-font-heading)] text-[17px] leading-[56px] font-extrabold lining-nums text-[var(--mj-ink)]">
          Majetek
        </span>
        {/* overflow-x-auto ořezává na hraně paddingu: p-1 (vyrovnané -m-1) dává místo fokusu tématu (2 px + 2 px) */}
        <nav aria-label="Navigace modulu Majetek" className="-m-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1">
          {nav.sections.map((s) => {
            const current = s.id === active.section;
            return (
              <Link
                key={s.id}
                href={s.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "box-border flex h-14 items-center whitespace-nowrap border-0 border-b-[3px] border-solid px-3",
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
          <Link
            href={nav.scanHref}
            aria-current={active.scan ? "page" : undefined}
            className={buttonClasses(
              { variant: "secondary" },
              active.scan ? "bg-[var(--mj-surface-sunken)]" : undefined,
            )}
          >
            <ScanLine className="h-4 w-4" aria-hidden />
            Skenovat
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
        />
      ) : null}
    </div>
  );
}
