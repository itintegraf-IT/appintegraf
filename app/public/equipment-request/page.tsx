import { ClipboardList } from "lucide-react";
import { auth } from "@/auth";
import { majetekFontClass } from "@/app/(dashboard)/equipment/_theme/fonts";
import "@/app/(dashboard)/equipment/_theme/majetek-theme.css";
import { PublicEquipmentRequestForm } from "./PublicEquipmentRequestForm";

export default async function PublicEquipmentRequestPage() {
  const session = await auth();
  const isLoggedIn = Boolean(session?.user?.id);

  // Stránka je mimo layout modulu: obal tématu dává prvkům sady (Select) proměnné --mj-* a písma.
  // data-module-surface="none": obal nekreslí vlastní pozadí, stránka si nechá svoje (bg-gray-50 / bg-white
  // přepíná globals.css podle tmavého režimu); tokeny sady dál následují tmavý režim.
  // Vzhled stránky se tu nemění (to řeší vlna 3).
  return (
    <div data-module="majetek" data-module-surface="none" className={majetekFontClass}>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
          <ClipboardList className="h-7 w-7 text-red-600" />
          Požadavek na techniku
        </h1>
        <p className="mt-1 text-gray-600">
          Vyplňte formulář pro požadavek na nové technické vybavení
        </p>
      </div>

      <PublicEquipmentRequestForm showInternalLink={isLoggedIn} />
    </div>
  );
}
