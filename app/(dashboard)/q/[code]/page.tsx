import { redirect } from "next/navigation";
import { ArrowLeft, MapPin, Package } from "lucide-react";
import { auth } from "@/auth";
import {
  TERRAIN_HINT,
  TERRAIN_OUTLINE,
  TERRAIN_PRIMARY,
  TerrainHeader,
  TerrainStatus,
} from "@/app/(dashboard)/equipment/_components/TerrainScreen";
import { ButtonLink } from "@/app/(dashboard)/equipment/_components/ui/Button";
import { majetekFontClass } from "@/app/(dashboard)/equipment/_theme/fonts";
import "@/app/(dashboard)/equipment/_theme/majetek-theme.css";
import { prisma } from "@/lib/db";
import { canReadEquipment } from "@/lib/equipment/access";
import { decideQrLanding, type QrLandingContext } from "@/lib/equipment/qr-landing";
import { resolveScanCode } from "@/lib/equipment/scan-resolve";

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Odkaz z QR štítku (modul Majetek): najde položku nebo místnost a otevře její kartu. */
export default async function QrLandingPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(`/q/${rawCode}`)}`);
  const userId = parseInt(session.user.id, 10);

  const { resolution } = await resolveScanCode(safeDecode(rawCode), "any");

  const ctx: QrLandingContext = { canReadItem: false, canReadRooms: await canReadEquipment(userId) };
  if (resolution.type === "item" || resolution.type === "ambiguous") {
    const item = await prisma.equipment_items.findUnique({
      where: { id: resolution.itemId },
      select: { category_id: true, name: true, asset_tag: true, qr_code: true },
    });
    if (item) {
      ctx.canReadItem = await canReadEquipment(userId, item.category_id);
      ctx.itemLabel = `${item.asset_tag ?? item.qr_code ?? ""} — ${item.name}`;
    }
  }
  if (resolution.type === "ambiguous") {
    const room = await prisma.equipment_rooms.findUnique({
      where: { id: resolution.roomId },
      select: { code: true, name: true },
    });
    if (room) ctx.roomLabel = `${room.code} — ${room.name}`;
  }

  const landing = decideQrLanding(resolution, ctx);
  if (landing.kind === "redirect") redirect(landing.href);

  // Terénní obrazovka (paleta B) mimo layout modulu: obal tématu, variantu terénu a písma si nese sama.
  // Terén je vždy světlý (i v tmavém režimu IGIS) a hlavní akce je modrá.
  return (
    <div data-module="majetek" data-module-variant="teren" className={`${majetekFontClass} mx-auto flex max-w-md flex-col`}>
      <TerrainHeader title={landing.kind === "choose" ? "Kód patří položce i místnosti" : landing.title} />
      <div className="flex flex-col gap-3 p-4">
        {landing.kind === "choose" ? (
          <>
            <p className={TERRAIN_HINT}>Vyberte, co chcete otevřít.</p>
            <ButtonLink href={landing.item.href} size="lg" className={`w-full justify-start ${TERRAIN_OUTLINE}`}>
              <Package size={20} aria-hidden="true" />
              <span className="min-w-0 truncate">Položka {landing.item.label}</span>
            </ButtonLink>
            <ButtonLink href={landing.room.href} size="lg" className={`w-full justify-start ${TERRAIN_OUTLINE}`}>
              <MapPin size={20} aria-hidden="true" />
              <span className="min-w-0 truncate">Místnost {landing.room.label}</span>
            </ButtonLink>
          </>
        ) : (
          <TerrainStatus tone={landing.tone === "warning" ? "warning" : "info"} role={landing.tone === "warning" ? "alert" : "status"}>
            {/* Nadpis je viditelně v hlavičce (h1); v živé oblasti je znovu skrytě, aby čtečka ohlásila nadpis
                i text jako dřív (aria-labelledby na živé oblasti čtečky spolehlivě neohlašují). */}
            <span className="sr-only">{landing.title}: </span>
            <span className="font-normal">{landing.text}</span>
          </TerrainStatus>
        )}
        {/* Jediná akce hlášky je plná (modrá); u volby položka/místnost jsou hlavní obě volby, odkaz je neutrální. */}
        <ButtonLink
          href="/equipment"
          variant={landing.kind === "choose" ? "secondary" : "primary"}
          size="lg"
          className={`mt-3 w-full ${landing.kind === "choose" ? "" : TERRAIN_PRIMARY}`}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Přejít do Majetku
        </ButtonLink>
      </div>
    </div>
  );
}
