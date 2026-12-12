import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Tlačítko sady modulu Majetek (vzor `ig-btn` z design systému Integraf).
 *
 * - `primary` jen pro jednu hlavní akci obrazovky. Barvu bere z `--mj-action`, která je mimo terén
 *   `--mj-primary` (červená) a v terénu (`data-module-variant="teren"`) `--mj-field-action` (modrá).
 *   Náhrada `var(--mj-primary)` platí, kdyby tlačítko stálo mimo obal modulu.
 * - Tmavý vzhled jen přes proměnné `--mj-*`, žádné `dark:` (terén musí zůstat světlý).
 * - Velikosti: `md` 36 px, `sm` 28 px, `lg` 48 px (terén). `aria-busy="true"` ztlumí tlačítko a dá kurzor progress.
 * - Fokus kreslí téma (`:focus-visible` v majetek-theme.css), tlačítko vlastní fokus nemá.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "sm" | "lg";

type ButtonStyleProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--mj-radius-md)] border font-bold no-underline " +
  "cursor-pointer transition-colors duration-[120ms] motion-reduce:transition-none " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 " +
  // ig-btn[aria-busy="true"]: probíhající akce (odesílání)
  "aria-busy:cursor-progress aria-busy:opacity-70 " +
  "[&_svg]:shrink-0";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--mj-action,var(--mj-primary))] border-[color:var(--mj-action,var(--mj-primary))] text-[var(--mj-on-primary)] " +
    "hover:bg-[var(--mj-action-hover,var(--mj-primary-hover))] hover:border-[color:var(--mj-action-hover,var(--mj-primary-hover))]",
  secondary:
    "bg-[var(--mj-surface-raised)] border-[color:var(--mj-line-strong)] text-[var(--mj-ink)] hover:bg-[var(--mj-surface-sunken)]",
  ghost: "bg-transparent border-transparent text-[var(--mj-ink)] hover:bg-[var(--mj-surface-sunken)]",
  danger:
    "bg-[var(--mj-surface-raised)] border-[color:var(--mj-danger)] text-[var(--mj-danger)] hover:bg-[var(--mj-danger-soft)]",
};

const SIZES: Record<ButtonSize, string> = {
  md: "h-9 px-4 text-[14px] leading-5",
  sm: "h-7 px-3 text-[13px] leading-5",
  // Terénní obrazovky (vlna 2, vzor tb-btn): 48 px, 16/20, odsazení 18 px.
  lg: "h-12 px-[18px] text-[16px] leading-5",
};

/** Třídy tlačítka; použitelné i pro jiné prvky se vzhledem tlačítka. */
export function buttonClasses({ variant = "secondary", size = "md" }: ButtonStyleProps = {}, className?: string) {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

export type ButtonProps = ButtonStyleProps & ButtonHTMLAttributes<HTMLButtonElement> & { ref?: ComponentProps<"button">["ref"] };

export function Button({ variant = "secondary", size = "md", type = "button", className, ...rest }: ButtonProps) {
  return <button type={type} className={buttonClasses({ variant, size }, className)} {...rest} />;
}

export type ButtonLinkProps = ButtonStyleProps & ComponentProps<typeof Link>;

/** Odkaz se vzhledem tlačítka (next/link). */
export function ButtonLink({ variant = "secondary", size = "md", className, ...rest }: ButtonLinkProps) {
  return <Link className={buttonClasses({ variant, size }, className)} {...rest} />;
}
