import type { ReactNode } from "react";

/**
 * Světlý „papír“ pod tištěným protokolem Majetku, jen na obrazovce (kolo oprav R43).
 *
 * - List `.equipment-protocol-print` nemá vlastní pozadí (barvy si nastavuje sám: text #111, šedé popisky),
 *   v tmavém režimu IGIS by jeho text ležel na tmavé stránce. Obal mu proto dá světlou plochu `--mj-paper`
 *   (v obou režimech bílá, viz `_theme/majetek-theme.css`), linku `--mj-line`, rohy 8 px a okraj 12 px.
 *   `color-scheme: light` drží světlé i systémové prvky uvnitř.
 * - V tisku obal nic nekreslí: `print:` varianty vynulují pozadí, linku, rohy, okraje i omezení šířky,
 *   takže tiskový výstup listu je stejný jako bez obalu.
 * - Šířka: 800 px listu + 2 × 12 px okraj + 2 × 1 px linka = 826 px; lišta `ProtocolToolbar` lícuje stejně.
 * - List samotný se nemění (jde sem jako `children`, otisk zdroje hlídá `protokol.test.tsx`).
 */
export const PROTOCOL_PAPER_CLASS =
  "mx-auto mb-4 max-w-[826px] rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-paper)] p-3 [color-scheme:light] " +
  "print:m-0 print:max-w-none print:rounded-none print:border-0 print:bg-transparent print:p-0";

export function ProtocolPaper({ children }: { children: ReactNode }) {
  return (
    <div data-protocol-paper="" className={PROTOCOL_PAPER_CLASS}>
      {children}
    </div>
  );
}
