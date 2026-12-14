import { redirect } from "next/navigation";
import { Info } from "lucide-react";
import { auth } from "@/auth";
import { canAdministerEquipment } from "@/lib/equipment/access";
import { ButtonLink } from "../../_components/ui/Button";
import { SettingsShell } from "../_components/SettingsShell";

/**
 * Fond předtištěných QR kódů se nepoužívá — štítek se tiskne až po zařazení (rozhodnutí 10/2026).
 * Skrytá stránka: v menu nastavení ani na rozcestníku odkaz nemá (jako dřív), proto žádná položka menu není aktivní.
 */
export default async function QrPoolPage() {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  const canAdmin = await canAdministerEquipment(userId);
  if (!canAdmin) redirect("/equipment");

  return (
    <SettingsShell active="/equipment/settings/qr-pool" canAdmin={canAdmin}>
      <div className="flex max-w-xl flex-col gap-4">
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)]"
        >
          <Info className="mt-1 h-5 w-5 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
          <div className="min-w-0">
            <h1 className="m-0 text-[20px] leading-7 font-extrabold text-[var(--mj-ink)]">Fond QR se nepoužívá</h1>
            <p className="m-0 mt-1 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
              Štítek se tiskne až po zařazení majetku — v souhrnu zařazení, na detailu položky nebo v seznamu přes filtr
              Bez štítku. Inventární číslo tak vždy pochází z číselné řady a štítky se nepárují ručně.
            </p>
          </div>
        </div>
        <ButtonLink href="/equipment/settings" className="w-fit max-sm:h-11">
          Zpět do nastavení
        </ButtonLink>
      </div>
    </SettingsShell>
  );
}
