"use client";

import { ArrowLeft, Printer } from "lucide-react";

import { Button, ButtonLink } from "../_components/ui/Button";

/** Výška tlačítek lišty na telefonu (jako `DIALOG_TOUCH` dialogů, bez varianty terénu — stránka v něm neleží). */
const PHONE_TOUCH = "max-sm:h-11";

type Props = {
  backHref: string;
};

/**
 * Lišta nad tištěným protokolem Majetku (vzor „Protokol (lišta)“): Zpět vlevo, Tisknout vpravo jako jediná
 * hlavní (červená) akce obrazovky.
 *
 * - Stojí MIMO list `.equipment-protocol-print`, takže na ni působí téma modulu (písmo, fokus `--mj-focus`)
 *   a list sám zůstává beze změny. Šířkou lícuje se světlým papírem `ProtocolPaper` pod listem (826 px, na střed);
 *   odsazení 8 px nad i pod lištou odpovídá dřívější mezeře (list měl okraj 8 px, lišta `mb-2`).
 * - Netiskne se: `no-print` z `protocol-print.css` (jako dřív lišta uvnitř listu) a pro jistotu `print:hidden`.
 * - Bez automatického tisku: ten dělá `ProtocolAutoPrint` při načtení stránky.
 * - Na telefonu mají obě tlačítka dotykový cíl 44 px: sem končí terénní tok (Přesun/Sken → „Tisk protokolu“).
 *   Na počítači zůstává výška `md`.
 *
 * Starší `ProtocolPrintBar` zůstává beze změny pro protokoly Personalistiky (leží mimo obal modulu Majetek,
 * proměnné `--mj-*` tam nejsou).
 */
export function ProtocolToolbar({ backHref }: Props) {
  return (
    <div className="no-print mx-auto flex max-w-[826px] flex-wrap items-center justify-between gap-3 py-2 print:hidden">
      <ButtonLink href={backHref} className={PHONE_TOUCH}>
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Zpět
      </ButtonLink>
      <Button variant="primary" className={PHONE_TOUCH} onClick={() => window.print()}>
        <Printer className="h-4 w-4" aria-hidden />
        Tisknout
      </Button>
    </div>
  );
}
