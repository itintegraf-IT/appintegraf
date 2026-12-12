"use client";

import { CircleAlert } from "lucide-react";
import { createContext, useContext, useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Formulářová pole sady modulu Majetek (vzor `ig-field`, `ig-label`, `ig-input`, `ig-help`).
 *
 * `Field` obalí popisek, vstup, nápovědu a chybu a přes kontext propojí vstup s id `htmlFor`
 * (`aria-describedby` na nápovědu a chybu, `aria-invalid` při chybě, `aria-required` u povinného pole).
 * - Propojí se vstup s `id` rovným `htmlFor`, nebo **jeden** vstup bez `id` (dostane `id={htmlFor}`).
 *   Propojení si vstup „zabere“ při renderu (první v pořadí); další vstup bez `id` zůstane nepropojený
 *   a bez `id` (žádné duplicitní id) a ve vývoji se vypíše `console.warn`.
 * - Nativní `required` se nepřidává: validace formuláře se tím nemění.
 * - Chyba (`FieldError`) má výchozí `role="alert"`, čtečka ji ohlásí jako dnes.
 *
 * Další vstupy sady (Select, DateInput) se napojí přes `useFieldControl`.
 */

/**
 * Kdo z potomků drží propojení s popiskem (token z useId vstupu), sdílené přes kontext.
 * `claim` zabere volné místo a vrátí, zda ho token drží; `release` ho uvolní, jen pokud ho token drží.
 */
type FieldSlot = { claim: (token: string) => boolean; release: (token: string) => void };

function createFieldSlot(): FieldSlot {
  let owner: string | null = null;
  return {
    claim(token) {
      if (owner === null) owner = token;
      return owner === token;
    },
    release(token) {
      if (owner === token) owner = null;
    },
  };
}

type FieldContextValue = {
  controlId: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
  slot: FieldSlot;
};

const FieldContext = createContext<FieldContextValue | null>(null);

type FieldControlInput = {
  id?: string;
  invalid?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: ComponentProps<"input">["aria-invalid"];
  "aria-required"?: ComponentProps<"input">["aria-required"];
};

/** Atributy, které má vstup dostat podle obalujícího `Field` (a vlastních props). */
export function useFieldControl(input: FieldControlInput) {
  const ctx = useContext(FieldContext);
  const token = useId();
  const field = claimFieldSlot(ctx, input.id, token) ? ctx : null;
  const slot = field?.slot;
  useEffect(() => {
    if (!slot) return;
    // Po StrictMode (mount → unmount → mount) si vstup propojení vezme zpět; při odpojení ho uvolní.
    slot.claim(token);
    return () => slot.release(token);
  }, [slot, token]);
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
 * Rozhodne, zda se vstup propojí s `Field`:
 * - `id === htmlFor` → ano (a zabere volné místo),
 * - bez `id` → jen když je místo volné nebo už jeho; jinak ne (bez id, aby nevzniklo duplicitní id),
 * - jiné `id` → ne (např. druhý vstup ve skupině s vlastním popiskem).
 */
function claimFieldSlot(ctx: FieldContextValue | null, id: string | undefined, token: string): boolean {
  if (!ctx) return false;
  const { slot, controlId } = ctx;
  if (id !== undefined && id !== controlId) return false;
  if (slot.claim(token)) return true;
  if (process.env.NODE_ENV !== "production") {
    console.warn(
      id === undefined
        ? `Field "${controlId}": další vstup bez id se nepropojí (popisek patří prvnímu vstupu). Dejte mu vlastní id a popisek.`
        : `Field "${controlId}": id "${id}" už nese jiný vstup v tomto poli (duplicitní id).`,
    );
  }
  return id !== undefined;
}

const CONTROL =
  "box-border w-full rounded-[var(--mj-radius-md)] border bg-[var(--mj-surface-raised)] px-3 text-[15px] leading-[22px] text-[var(--mj-ink)] " +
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
  const [slot] = useState(createFieldSlot);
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
      <FieldContext.Provider value={{ controlId: htmlFor, describedBy, invalid: hasError, required, slot }}>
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
