import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { canAdministerEquipment } from "@/lib/equipment/access";
import { FolderTree, Shield, Upload, Bell, LayoutGrid, Hash, ListChecks, Banknote, ClipboardCheck } from "lucide-react";

const cards = [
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
] as const;

export default async function EquipmentSettingsHubPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  if (!(await canAdministerEquipment(userId))) redirect("/equipment");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Nastavení majetku</h1>
        <p className="mt-1 text-gray-600">Převzetí stavu, import, ceny, skupiny, přístupy, inventární čísla, štítky, příprava dat a notifikace</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ href, icon: Icon, title, hint }) => (
          <Link
            key={href}
            href={href}
            className="flex items-start gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50/50"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-600">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold text-gray-900">{title}</p>
              <p className="mt-1 text-sm text-gray-600">{hint}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
