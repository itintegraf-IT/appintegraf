import Link from "next/link";
import { Check, ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Stavební prvky terénních obrazovek (paleta B, artboard „Sken-teren“): Sken, Přesun, `/q/[code]`.
 *
 * Kreslí se uvnitř prvku s `data-module-variant="teren"`, který je vždy světlý a přepne hlavní akci
 * (`--mj-action`, tlačítko `primary` sady) na modrou `--mj-field-action`. Proto jen proměnné `--mj-*`,
 * žádné třídy tokenů IGIS (ty by v tmavém režimu terén ztmavily).
 *
 * - Dotykové cíle ≥ 44 px (tlačítka sady `size="lg"` = 48 px, odkazy v hlavičce 44 px).
 * - Vstupy a textová pole mají písmo 16 px: iOS při fokusu na pole s menším písmem přibližuje stránku.
 * - Červená jen jako proužek značky v hlavičce (a v inventuře pro „Chybí“); akce jsou modré.
 */

/** Popisek pole přes celou šířku (vzor: 15/20 tučně), přidává se ke `Label` sady. */
export const TERRAIN_LABEL = "text-[15px] leading-5";

/** Jednořádkový vstup terénu (vzor `tb-input`): 48 px, linka 2 px v barvě textu, písmo 16 px. Ke `Input` sady. */
export const TERRAIN_INPUT = "h-12 border-2 border-[color:var(--mj-ink)] text-[16px]";

/** Víceřádkové pole terénu: linka 2 px, písmo 16 px (bez zvětšení na iOS). Ke `Textarea` sady. */
export const TERRAIN_TEXTAREA = "min-h-[88px] border-2 border-[color:var(--mj-ink)] text-[16px]";

/** Vedlejší tlačítko terénu (vzor `tb-btn--out`): bílé s modrou linkou a textem. Ke `Button` sady (`size="lg"`). */
export const TERRAIN_OUTLINE =
  "border-2 border-[color:var(--mj-field-action)] bg-[var(--mj-surface-raised)] text-[var(--mj-field-action)] " +
  "hover:border-[color:var(--mj-action-hover)] hover:bg-[var(--mj-info-soft)] hover:text-[var(--mj-action-hover)]";

/** Hlavní tlačítko terénu: k `Button variant="primary" size="lg"` jen linku 2 px jako vzor. */
export const TERRAIN_PRIMARY = "border-2";

/** Textový odkaz terénu (modrý, dotykový cíl 44 px). */
export const TERRAIN_LINK =
  "inline-flex min-h-11 items-center font-bold text-[var(--mj-field-action)] underline hover:text-[var(--mj-action-hover)]";

/**
 * Odkaz terénu na vlastním řádku (např. „Tisk protokolu“ pod textem hlášení): `TERRAIN_LINK` s `flex`
 * místo `inline-flex`. Skládá se přes `cn` (tailwind-merge), takže na prvku zůstane jediná třída zobrazení.
 */
export const TERRAIN_LINK_BLOCK = cn(TERRAIN_LINK, "flex");

/** Pomocný text pod polem nebo nad obsahem. */
export const TERRAIN_HINT = "m-0 text-[14px] leading-[19px] text-[var(--mj-ink-muted)]";

/**
 * Hlavička terénní obrazovky: červený proužek značky 6 px, zpět (ikona 44 × 44 s přístupným názvem),
 * nadpis h1 a volitelné akce vpravo (např. odkaz „Nezařazené“). Řádek hlavičky má aspoň 56 px.
 *
 * Volitelně (Sken, Přesun a `/q` je nepoužívají, jejich markup je beze změny):
 * - `backVariant="text"`: zpět jako chevron s viditelným textem `backLabel` (dotykový cíl 44 px); viditelný
 *   text je zároveň přístupný název, proto bez `aria-label`/`title`.
 * - bez `title`: hlavička bez h1 (nadpis stránky je v těle, např. inventura skupiny s počítadly pod ním).
 * - `variant="office"`: stejná hlavička v běžném tématu modulu (bez proužku značky, linka `--mj-line`),
 *   pro inventuru dokladem, která sdílí obrazovku s inventurou skenem.
 */
export function TerrainHeader({
  title,
  backHref,
  backLabel = "Zpět",
  backVariant = "icon",
  variant = "terrain",
  actions,
}: {
  title?: ReactNode;
  backHref?: string;
  backLabel?: string;
  backVariant?: "icon" | "text";
  variant?: "terrain" | "office";
  actions?: ReactNode;
}) {
  const terrain = variant === "terrain";
  return (
    <header
      className={cn(
        "border-b",
        terrain ? "border-[color:var(--mj-ink)]" : "border-[color:var(--mj-line)]",
        "bg-[var(--mj-surface-raised)]",
      )}
    >
      {terrain ? <div aria-hidden="true" data-terrain-stripe="" className="h-1.5 bg-[var(--mj-primary)]" /> : null}
      <div className={cn("flex min-h-14 items-center gap-1 py-1", backHref ? "pr-2 pl-1" : "px-4")}>
        {backHref && backVariant === "text" ? (
          <Link
            href={backHref}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[var(--mj-radius-md)] pr-2 pl-1 text-[15px] leading-5 font-bold text-[var(--mj-ink)] no-underline hover:bg-[var(--mj-surface-sunken)]"
          >
            <ChevronLeft size={22} strokeWidth={2.25} aria-hidden="true" />
            {backLabel}
          </Link>
        ) : backHref ? (
          <Link
            href={backHref}
            aria-label={backLabel}
            title={backLabel}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--mj-radius-md)] text-[var(--mj-ink)] hover:bg-[var(--mj-surface-sunken)]"
          >
            <ChevronLeft size={22} strokeWidth={2.25} aria-hidden="true" />
          </Link>
        ) : null}
        {title != null ? (
          <h1 className="m-0 min-w-0 flex-1 text-[18px] leading-6 font-extrabold text-[var(--mj-ink)]">{title}</h1>
        ) : null}
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
      </div>
    </header>
  );
}

/** Odkaz v hlavičce terénu (modrý text, dotykový cíl 44 px). */
export function TerrainHeaderLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center rounded-[var(--mj-radius-md)] px-2 text-[15px] leading-5 font-bold text-[var(--mj-field-action)] hover:text-[var(--mj-action-hover)]"
    >
      {children}
    </Link>
  );
}

export type TerrainStatusTone = "success" | "info" | "warning" | "error";

const STATUS_TONE: Record<TerrainStatusTone, { border: string; dot: string; glyph: ReactNode }> = {
  success: {
    border: "border-[color:var(--mj-success)]",
    dot: "bg-[var(--mj-success)]",
    glyph: <Check size={14} strokeWidth={3} aria-hidden="true" />,
  },
  info: { border: "border-[color:var(--mj-info)]", dot: "bg-[var(--mj-info)]", glyph: "i" },
  warning: { border: "border-[color:var(--mj-warning)]", dot: "bg-[var(--mj-warning)]", glyph: "!" },
  error: { border: "border-[color:var(--mj-danger)]", dot: "bg-[var(--mj-danger)]", glyph: "!" },
};

/**
 * Stavové hlášení terénu (vzor: linka 2 px a plné kolečko ve stavové barvě, text 15 px tučně v barvě textu).
 * Výchozí role: chyba `alert`, ostatní `status` (jako dřívější hlášky skenu a přesunu); jde přepsat.
 */
export function TerrainStatus({
  tone,
  role,
  children,
  className,
}: {
  tone: TerrainStatusTone;
  role?: "alert" | "status";
  children: ReactNode;
  className?: string;
}) {
  const t = STATUS_TONE[tone];
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : "status")}
      data-tone={tone}
      className={cn(
        "flex items-start gap-2.5 rounded-[var(--mj-radius-lg)] border-2 bg-[var(--mj-surface-raised)] p-3",
        t.border,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[14px] leading-none font-black text-[var(--mj-on-primary)]",
          t.dot,
        )}
      >
        {t.glyph}
      </span>
      <div className="min-w-0 flex-1 text-[15px] leading-[21px] font-bold text-[var(--mj-ink)]">{children}</div>
    </div>
  );
}
