"use client";

import { CircleAlert } from "lucide-react";
import { createContext, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Formulářová pole sady modulu Majetek (vzor `ig-field`, `ig-label`, `ig-input`, `ig-help`).
 *
 * `Field` obalí popisek, vstup, nápovědu a chybu a přes kontext propojí vstup s id `htmlFor`
 * (`aria-describedby` na nápovědu a chybu, `aria-invalid` při chybě, `aria-required` u povinného pole).
 * - Propojí se každý vstup sady **bez `id`** (dostane `id={htmlFor}`) a vstup s `id` rovným `htmlFor`.
 *   Vstup s jiným `id` se nepropojí (např. druhý vstup ve skupině s vlastním popiskem).
 * - **Více vstupů v jednom `Field`** (např. rozsah dat od–do): každý musí mít vlastní, odlišné `id`.
 *   Dva vstupy bez `id` by dostaly stejné `id={htmlFor}`. Ve vývoji to po připojení odhalí kontrola
 *   v `Field` (`countElementsWithId`), která jednou vypíše `console.warn`.
 * - Nativní `required` se nepřidává: validace formuláře se tím nemění.
 * - Chyba (`FieldError`) má výchozí `role="alert"`, čtečka ji ohlásí jako dnes.
 *
 * Další vstupy sady (Select, DateInput) se napojí přes `useFieldControl`.
 */

type FieldContextValue = {
  controlId: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
};

const FieldContext = createContext<FieldContextValue | null>(null);

type FieldControlInput = {
  id?: string;
  invalid?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: ComponentProps<"input">["aria-invalid"];
  "aria-required"?: ComponentProps<"input">["aria-required"];
};

/** Obalující `Field`, pokud se vstup s tímto `id` (nebo bez id) má s ním propojit, jinak `null`. */
function useMatchingField(id: string | undefined): FieldContextValue | null {
  const ctx = useContext(FieldContext);
  return ctx !== null && (id === undefined || id === ctx.controlId) ? ctx : null;
}

/**
 * Má obalující (propojený) `Field` vlastní chybu (`error`)? Vstup pak nemá kreslit druhou hlášku
 * (Select u prázdného povinného výběru).
 */
export function useFieldHasError(id?: string): boolean {
  return useMatchingField(id)?.invalid ?? false;
}

/** Atributy, které má vstup dostat podle obalujícího `Field` (a vlastních props). */
export function useFieldControl(input: FieldControlInput) {
  const field = useMatchingField(input.id);
  const invalid = Boolean(input.invalid) || Boolean(field?.invalid);
  const describedBy = [input["aria-describedby"], field?.describedBy].filter(Boolean).join(" ");
  return {
    id: input.id ?? field?.controlId,
    invalid,
    "aria-describedby": describedBy || undefined,
    "aria-invalid": invalid ? (true as const) : input["aria-invalid"],
    "aria-required": field?.required ? (true as const) : input["aria-required"],
  };
}

/**
 * Počet prvků s daným `id` pod `root` (vývojová kontrola duplicitního id ve `Field`).
 * Bere cokoli s `querySelectorAll` (document, element), aby šla testovat bez DOM.
 */
export function countElementsWithId(root: { querySelectorAll(selector: string): { length: number } }, id: string): number {
  if (!id) return 0;
  return root.querySelectorAll(`[id="${id.replace(/["\\]/g, "\\$&")}"]`).length;
}

/**
 * Písmo polí 15 px, na telefonu (pod `sm`) 16 px: iOS při fokusu pole s písmem pod 16 px přiblíží stránku.
 * `max-sm:text-[16px]` má jinou variantu než `leading-[22px]`, takže ho tailwind-merge nezahodí (výška řádku zůstává).
 */
export const CONTROL_TEXT = "text-[15px] leading-[22px] max-sm:text-[16px]";

const CONTROL =
  `box-border w-full rounded-[var(--mj-radius-md)] border bg-[var(--mj-surface-raised)] px-3 ${CONTROL_TEXT} text-[var(--mj-ink)] ` +
  "placeholder:text-[var(--mj-ink-muted)] disabled:cursor-not-allowed disabled:opacity-60";
const CONTROL_OK = "border-[color:var(--mj-line-strong)] focus:border-[color:var(--mj-ink)]";
const CONTROL_INVALID = "border-[color:var(--mj-danger)]";

export type LabelProps = {
  htmlFor: string;
  children: ReactNode;
  required?: boolean;
  className?: string;
};

export function Label({ htmlFor, children, required, className }: LabelProps) {
  return (
    <label htmlFor={htmlFor} className={cn("text-[13px] leading-[18px] font-bold text-[var(--mj-ink)]", className)}>
      {children}
      {required ? (
        <span aria-hidden="true" className="ml-0.5 text-[var(--mj-ink-muted)]">
          *
        </span>
      ) : null}
    </label>
  );
}

export type InputProps = ComponentProps<"input"> & { invalid?: boolean };

export function Input({ invalid, className, id, ...rest }: InputProps) {
  const { invalid: isInvalid, ...aria } = useFieldControl({
    id,
    invalid,
    "aria-describedby": rest["aria-describedby"],
    "aria-invalid": rest["aria-invalid"],
    "aria-required": rest["aria-required"],
  });
  return <input {...rest} {...aria} className={cn(CONTROL, "h-9", isInvalid ? CONTROL_INVALID : CONTROL_OK, className)} />;
}

export type TextareaProps = ComponentProps<"textarea"> & { invalid?: boolean };

export function Textarea({ invalid, className, id, ...rest }: TextareaProps) {
  const { invalid: isInvalid, ...aria } = useFieldControl({
    id,
    invalid,
    "aria-describedby": rest["aria-describedby"],
    "aria-invalid": rest["aria-invalid"],
    "aria-required": rest["aria-required"],
  });
  return (
    <textarea
      {...rest}
      {...aria}
      className={cn(CONTROL, "min-h-[88px] resize-y py-2", isInvalid ? CONTROL_INVALID : CONTROL_OK, className)}
    />
  );
}

export type FieldErrorProps = Omit<ComponentProps<"p">, "id" | "children"> & { id: string; children: ReactNode };

/**
 * Chyba u pole: ikona + text v barvě --mj-danger (barva není jediný nositel významu).
 * Výchozí `role="alert"` (jako dnešní chyby v modulu), jde přepsat; ostatní atributy se předají.
 */
export function FieldError({ id, children, className, role = "alert", ...rest }: FieldErrorProps) {
  return (
    <p {...rest} id={id} role={role} className={cn("m-0 flex items-start gap-1 text-[12px] leading-4 text-[var(--mj-danger)]", className)}>
      <CircleAlert size={16} strokeWidth={2} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export type FieldProps = {
  label: ReactNode;
  htmlFor: string;
  error?: ReactNode;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
};

export function Field({ label, htmlFor, error, hint, required = false, children, className }: FieldProps) {
  // Vývojová kontrola po připojení: víc prvků s id={htmlFor} (typicky dva vstupy bez id) → jedno varování
  // na instanci Field. Běží po každém commitu (vstup se může objevit podmíněně), varuje nejvýš jednou.
  const warnedRef = useRef(false);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || warnedRef.current) return;
    if (countElementsWithId(document, htmlFor) > 1) {
      warnedRef.current = true;
      console.warn(
        `Field "${htmlFor}": v dokumentu je víc prvků s id="${htmlFor}". Více vstupů v jednom Field musí mít vlastní, odlišná id.`,
      );
    }
  });
  const hasError = error !== undefined && error !== null && error !== false && error !== "";
  const hasHint = hint !== undefined && hint !== null && hint !== false && hint !== "";
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;
  const describedBy = [hasHint ? hintId : null, hasError ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} required={required}>
        {label}
      </Label>
      <FieldContext.Provider value={{ controlId: htmlFor, describedBy, invalid: hasError, required }}>
        {children}
      </FieldContext.Provider>
      {hasHint ? (
        <p id={hintId} className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
          {hint}
        </p>
      ) : null}
      {hasError ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}
