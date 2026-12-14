import { Banknote, Bell, ClipboardCheck, FolderTree, Hash, LayoutGrid, ListChecks, Shield, Upload, type LucideIcon } from "lucide-react";

/**
 * Stránky Nastavení majetku — jediný zdroj pro rozcestník (`settings/page.tsx`) i levé menu (`SettingsShell`).
 *
 * Položky, pořadí, cíle, názvy a popisy jsou přesně karty rozcestníku před redesignem (BASE f793949).
 * Rozdělení do skupin je podle artboardu Nastaveni. Skrytý Fond QR (`settings/qr-pool`) rozcestník neměl,
 * proto tu není ani v menu.
 */

export type SettingsNavItem = {
  href: string;
  icon: LucideIcon;
  title: string;
  hint: string;
};

export type SettingsNavGroup = { label: string; items: SettingsNavItem[] };

export const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [
  {
    label: "Převzetí a data",
    items: [
      {
        href: "/equipment/settings/prevzeti",
        icon: ClipboardCheck,
        title: "Převzetí stavu",
        hint: "Převzetí stavu majetku z účetní evidence a inventury (náhled → provedení)",
      },
      {
        href: "/equipment/settings/data-prep",
        icon: ListChecks,
        title: "Příprava dat",
        hint: "Místnosti a držitelé z původní evidence — náhled a provedení",
      },
      {
        href: "/equipment/import",
        icon: Upload,
        title: "Import z Excelu",
        hint: "Hromadné zavedení majetku jako nezařazeného",
      },
      {
        href: "/equipment/settings/ceny",
        icon: Banknote,
        title: "Ceny z ABRA Gen",
        hint: "Pořizovací ceny a data pořízení z exportu Gen — náhled a zápis vybraných",
      },
    ],
  },
  {
    label: "Číselníky a přístupy",
    items: [
      {
        href: "/equipment/settings/categories",
        icon: FolderTree,
        title: "Skupiny majetku",
        hint: "Přidání, úprava a mazání skupin a zodpovědných uživatelů",
      },
      {
        href: "/equipment/settings/access",
        icon: Shield,
        title: "Přístupy",
        hint: "Přiřazení skupin majetku uživatelům (čtení)",
      },
      {
        href: "/equipment/settings/numbering",
        icon: Hash,
        title: "Inventární čísla",
        hint: "Číselná řada drobného majetku (navazuje na ABRA Gen)",
      },
    ],
  },
  {
    label: "Tisk a upozornění",
    items: [
      {
        href: "/equipment/settings/labels",
        icon: LayoutGrid,
        title: "Štítky / mřížka A4",
        hint: "Rozložení QR štítků na arch (majetek i místnosti)",
      },
      {
        href: "/equipment/settings/notifications",
        icon: Bell,
        title: "Notifikace pohybů",
        hint: "Další příjemci vedle držitele a účtárny (oddělení Účetnictví)",
      },
    ],
  },
];

/** Všechny položky v pořadí rozcestníku. */
export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = SETTINGS_NAV_GROUPS.flatMap((g) => g.items);

/** Cesta rozcestníku (pro `SettingsShell active`); v menu nemá položku, žádný odkaz tedy není aktivní. */
export const SETTINGS_HUB_HREF = "/equipment/settings";
