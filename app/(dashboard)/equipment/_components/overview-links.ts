import { buildModuleNav, moduleNavHrefs } from "./module-nav";

/**
 * Odkazy Přehledu evidence (`/equipment`) jako čistá data: cesty záložek a rychlých filtrů
 * a dlaždice, které po redesignu zůstávají jen tam, kde jejich cíl chybí v navigaci modulu.
 */

export type EquipmentListPathOptions = {
  tab?: "requests";
  /** `all` = celá evidence, `mine` = výslovně vlastní vybavení (správci jinak dostanou celou evidenci). */
  scope?: "all" | "mine";
  sort?: string;
  dir?: string;
  view?: string;
  /** Bez místnosti (`room_id` null). */
  unassigned?: boolean;
  /** Bez aktivního držitele (skladem). */
  noHolder?: boolean;
  /** Bez potvrzeného štítku. */
  labelMissing?: boolean;
};

/**
 * Rozsah Přehledu: výslovný parametr `scope=all|mine` má přednost, jinak správce evidence
 * (`canManageRegister`) vidí celou evidenci a zaměstnanec své vybavení
 * (rozhodnutí Vojty 14. 12. 2026; do té doby bylo výchozí `mine` pro všechny).
 */
export function resolveOverviewScope(param: string | undefined, registerManager: boolean): "all" | "mine" {
  if (param === "all" || param === "mine") return param;
  return registerManager ? "all" : "mine";
}

/** Zachová `tab`, `scope` a řazení při přepínání záložek (beze změny proti stavu před redesignem). */
export function equipmentListPath(opts: EquipmentListPathOptions) {
  const q = new URLSearchParams();
  if (opts.tab === "requests") q.set("tab", "requests");
  if (opts.scope === "all" || opts.scope === "mine") q.set("scope", opts.scope);
  if (opts.sort) q.set("sort", opts.sort);
  if (opts.dir) q.set("dir", opts.dir);
  if (opts.view) q.set("view", opts.view);
  if (opts.unassigned) q.set("unassigned", "1");
  if (opts.noHolder) q.set("no_holder", "1");
  if (opts.labelMissing) q.set("label", "missing");
  const s = q.toString();
  return s ? `/equipment?${s}` : "/equipment";
}

export type OverviewTileIcon = "rooms" | "plan" | "scan" | "presun" | "inventura" | "prirazeni" | "skladem" | "reporty";

export type OverviewTile = { href: string; label: string; hint: string; icon: OverviewTileIcon };

/**
 * Dlaždice Přehledu před redesignem (stejné cíle, popisky, pořadí i podmínka: Skladem jen `registerManager`).
 * Artboard Main je nemá, protože cíle jsou v navigaci modulu (R33).
 */
export function legacyOverviewTiles(registerManager: boolean): OverviewTile[] {
  return [
    { href: "/equipment/rooms", icon: "rooms", label: "Místnosti", hint: "Umístění majetku" },
    { href: "/equipment/plan", icon: "plan", label: "Půdorys", hint: "Interaktivní plán" },
    { href: "/equipment/scan", icon: "scan", label: "Skenovat", hint: "QR a ruční kód" },
    { href: "/equipment/presun", icon: "presun", label: "Přesun", hint: "Mezi místnostmi" },
    { href: "/equipment/inventura", icon: "inventura", label: "Inventura", hint: "Kontrola stavu" },
    { href: "/equipment/prirazeni", icon: "prirazeni", label: "Přiřazení", hint: "Uživatelům" },
    ...(registerManager
      ? [{ href: "/equipment?scope=all&no_holder=1", icon: "skladem" as const, label: "Skladem", hint: "Nepřiřazené kusy" }]
      : []),
    { href: "/equipment/reporty", icon: "reporty", label: "Reporty", hint: "Přehledy" },
  ];
}

/**
 * Dlaždice, jejichž cíl navigace modulu pro dané oprávnění neukazuje: ty na Přehledu zůstávají, aby žádný
 * dnešní odkaz nezmizel. Oprávnění odpovídají `layout.tsx` (`canAdmin` = `canAdministerEquipment`,
 * `canManageRegister`, `canSeeRequests` = čtení modulu).
 *
 * Dnes se to týká jen Skladem pro správce evidence bez práv administrátora modulu (Editor): navigace
 * ukazuje Skladem jen `canAdmin`.
 */
export function tilesOutsideNav(p: { registerManager: boolean; canAdmin: boolean; canSeeRequests: boolean }): OverviewTile[] {
  const navHrefs = new Set(
    moduleNavHrefs(buildModuleNav({ canAdmin: p.canAdmin, canManageRegister: p.registerManager, canSeeRequests: p.canSeeRequests })),
  );
  return legacyOverviewTiles(p.registerManager).filter((tile) => !navHrefs.has(tile.href));
}
