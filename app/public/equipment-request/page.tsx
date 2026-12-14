import { ClipboardList } from "lucide-react";
import { auth } from "@/auth";
import { majetekFontClass } from "@/app/(dashboard)/equipment/_theme/fonts";
import "@/app/(dashboard)/equipment/_theme/majetek-theme.css";
import { PublicEquipmentRequestForm } from "./PublicEquipmentRequestForm";

export default async function PublicEquipmentRequestPage() {
  const session = await auth();
  const isLoggedIn = Boolean(session?.user?.id);

  // Stránka je mimo layout modulu: obal tématu dává prvkům sady proměnné --mj-* a písma.
  // Obal modulu nekreslí vlastní pozadí (R25) ani nevynucuje světlé schéma (R21): pozadí stránky dává
  // veřejný layout (globals.css ho přepíná podle tmavého režimu) a tokeny --mj-* následují tmavý režim IGIS.
  // Task 16: nadpis, karta formuláře a pole ze sady modulu; rozvržení, pole a texty beze změny.
  return (
    <div data-module="majetek" className={majetekFontClass}>
      <div className="mb-6">
        <h1 className="m-0 flex items-center gap-2 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">
          <ClipboardList className="h-7 w-7 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
          Požadavek na techniku
        </h1>
        <p className="m-0 mt-1 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">
          Vyplňte formulář pro požadavek na nové technické vybavení
        </p>
      </div>

      <PublicEquipmentRequestForm showInternalLink={isLoggedIn} />
    </div>
  );
}
