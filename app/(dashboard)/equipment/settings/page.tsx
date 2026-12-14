import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { canAdministerEquipment } from "@/lib/equipment/access";
import { SettingsPageHeader, SettingsShell } from "./_components/SettingsShell";
import { SETTINGS_HUB_HREF, SETTINGS_NAV_ITEMS } from "./_components/settings-nav";

/*
 * Rozcestník Nastavení (Task 15, artboard Nastaveni): vlevo menu nastavení, vpravo stejné karty jako dřív
 * (cíl, ikona, název, popis z `settings-nav.ts`). Karty jsou odkazy, žádná červená akce.
 */
export default async function EquipmentSettingsHubPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");

  return (
    <SettingsShell active={SETTINGS_HUB_HREF} canAdmin={canAdmin}>
      <SettingsPageHeader
        title="Nastavení majetku"
        subtitle="Převzetí stavu, import, ceny, skupiny, přístupy, inventární čísla, štítky, příprava dat a notifikace"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {SETTINGS_NAV_ITEMS.map(({ href, icon: Icon, title, hint }) => (
          <Link
            key={href}
            href={href}
            className="flex items-start gap-4 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-5 text-[var(--mj-ink)] no-underline transition-colors duration-[120ms] hover:border-[color:var(--mj-line-strong)] hover:bg-[var(--mj-surface)] motion-reduce:transition-none"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--mj-radius-lg)] bg-[var(--mj-surface-sunken)] text-[var(--mj-ink-muted)]">
              <Icon className="h-6 w-6" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="m-0 text-[15px] leading-[22px] font-bold text-[var(--mj-ink)]">{title}</p>
              <p className="m-0 mt-1 text-[14px] leading-5 text-[var(--mj-ink-muted)]">{hint}</p>
            </div>
          </Link>
        ))}
      </div>
    </SettingsShell>
  );
}
