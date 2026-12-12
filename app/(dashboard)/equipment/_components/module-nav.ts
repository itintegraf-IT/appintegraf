/**
 * Navigace modulu Majetek jako čistá data (vykresluje ji EquipmentModuleNav.tsx).
 *
 * Sekce podle artboardu Main: Evidence, Pohyby, Inventura, Reporty; vpravo Skenovat a ikona Nastavení.
 * Viditelnost odkazů je stejná jako před redesignem:
 * - Inventarizace jen `canManageRegister`,
 * - Skladem a Nastavení jen `canAdmin`,
 * - Požadavky (záložka Přehledu `?tab=requests`, v Pohybech) jen `canSeeRequests`: stejná podmínka jako
 *   přepínač Požadavky na Přehledu (`canSeeEquipmentRequests`), jinak by API vrátilo 403,
 * - ostatní všichni.
 */

export type ModuleNavSectionId = "evidence" | "pohyby" | "inventura" | "reporty";

export type ModuleNavItem = { href: string; label: string };

export type ModuleNavSection = {
  id: ModuleNavSectionId;
  label: string;
  /** Odkaz sekce v horní liště = první položka její podnavigace. */
  href: string;
  subnav: ModuleNavItem[];
};

export type ModuleNav = {
  sections: ModuleNavSection[];
  scanHref: "/equipment/scan";
  settingsHref: string | null;
};

export const OVERVIEW_HREF = "/equipment";
export const SKLADEM_HREF = "/equipment?scope=all&no_holder=1";
/** Záložka Požadavky na Přehledu (stejný parametr jako `equipmentListPath({ tab: "requests" })` v page.tsx). */
export const REQUESTS_HREF = "/equipment?tab=requests";
export const INVENTARIZACE_HREF = "/equipment/inventarizace";
export const SCAN_HREF = "/equipment/scan";
export const SETTINGS_HREF = "/equipment/settings";

function section(id: ModuleNavSectionId, label: string, subnav: ModuleNavItem[]): ModuleNavSection {
  return { id, label, href: subnav[0].href, subnav };
}

export function buildModuleNav(p: { canAdmin: boolean; canManageRegister: boolean; canSeeRequests?: boolean }): ModuleNav {
  return {
    sections: [
      section("evidence", "Evidence", [
        { href: OVERVIEW_HREF, label: "Přehled" },
        ...(p.canAdmin ? [{ href: SKLADEM_HREF, label: "Skladem" }] : []),
        { href: "/equipment/rooms", label: "Místnosti" },
        { href: "/equipment/plan", label: "Půdorys" },
        { href: "/equipment/prirazeni", label: "Přiřazení" },
      ]),
      section("pohyby", "Pohyby", [
        { href: "/equipment/presun", label: "Přesun" },
        ...(p.canSeeRequests ? [{ href: REQUESTS_HREF, label: "Požadavky" }] : []),
      ]),
      section("inventura", "Inventura", [
        { href: "/equipment/inventura", label: "Inventura" },
        ...(p.canManageRegister ? [{ href: INVENTARIZACE_HREF, label: "Inventarizace" }] : []),
      ]),
      section("reporty", "Reporty", [{ href: "/equipment/reporty", label: "Reporty" }]),
    ],
    scanHref: SCAN_HREF,
    settingsHref: p.canAdmin ? SETTINGS_HREF : null,
  };
}

/** Všechny odkazy navigace (sekce, podnavigace, Skenovat, Nastavení) bez duplicit. */
export function moduleNavHrefs(nav: ModuleNav): string[] {
  const all = [
    ...nav.sections.flatMap((s) => [s.href, ...s.subnav.map((i) => i.href)]),
    nav.scanHref,
    ...(nav.settingsHref ? [nav.settingsHref] : []),
  ];
  return [...new Set(all)];
}

export type ModuleNavActive = {
  section: ModuleNavSectionId | null;
  /** href aktivní položky podnavigace. */
  item: string | null;
  scan: boolean;
  settings: boolean;
};

type SearchParamsLike = { get(name: string): string | null } | null;

/**
 * Aktivní sekce a položka podle cesty a parametrů. Pravidla převzatá z dnešní navigace:
 * - Přehled: `/equipment`, `/equipment/add…`, `/equipment/<id>…`, ale ne Skladem (`no_holder=1`);
 * - Skladem: přesně `/equipment` s `no_holder=1`;
 * - ostatní podle začátku cesty.
 * Nově: s `canSeeRequests` mají Požadavky (`/equipment?tab=requests`) přednost před Přehledem i Skladem,
 * protože stránka pak ukazuje záložku Požadavky (přepínač na stránce `no_holder` zachovává). Bez
 * `canSeeRequests` (výchozí, stejně jako prop navigace) platí dnešní pravidlo. Protokoly patří do Pohybů.
 */
export function resolveModuleNavActive(
  pathname: string,
  searchParams: SearchParamsLike,
  { canSeeRequests = false }: { canSeeRequests?: boolean } = {},
): ModuleNavActive {
  const none: ModuleNavActive = { section: null, item: null, scan: false, settings: false };
  const at = (section: ModuleNavSectionId, item: string | null): ModuleNavActive => ({ ...none, section, item });

  if (pathname === "/equipment") {
    if (canSeeRequests && searchParams?.get("tab") === "requests") return at("pohyby", REQUESTS_HREF);
    if (searchParams?.get("no_holder") === "1") return at("evidence", SKLADEM_HREF);
    return at("evidence", OVERVIEW_HREF);
  }
  // dnes: /^\/equipment\/(add|\d+)/ (Přidat, detail, úprava)
  if (/^\/equipment\/(add|\d+)/.test(pathname)) return at("evidence", OVERVIEW_HREF);

  // dnes `startsWith` bez lomítka; odkazy modulu nemají sourozence se stejným začátkem, výsledek je stejný
  const byPrefix: [string, ModuleNavSectionId, string | null][] = [
    ["/equipment/prirazeni", "evidence", "/equipment/prirazeni"],
    ["/equipment/rooms", "evidence", "/equipment/rooms"],
    ["/equipment/plan", "evidence", "/equipment/plan"],
    ["/equipment/presun", "pohyby", "/equipment/presun"],
    ["/equipment/protokol", "pohyby", null],
    ["/equipment/inventura", "inventura", "/equipment/inventura"],
    [INVENTARIZACE_HREF, "inventura", INVENTARIZACE_HREF],
    ["/equipment/reporty", "reporty", "/equipment/reporty"],
  ];
  for (const [base, section, item] of byPrefix) {
    if (pathname.startsWith(base)) return at(section, item);
  }

  if (pathname.startsWith(SCAN_HREF)) return { ...none, scan: true };
  if (pathname.startsWith(SETTINGS_HREF)) return { ...none, settings: true };
  return none;
}
