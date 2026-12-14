"use client";

import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronDown, Search } from "lucide-react";
import { useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { normalizeEquipmentSearch } from "../equipment-search";
import { FieldError, useFieldControl, useFieldHasError } from "./Field";

/**
 * Výběr jedné hodnoty s vyhledáváním (náhrada nativního `<select>` a dřívějšího `EquipmentFilterCombobox`).
 *
 * - Prázdná hodnota `""` znamená „nevybráno / Vše“. Se zadaným `allLabel` je první volbou s hodnotou `""`.
 * - S `name` vyrenderuje `<input type="hidden" name value>`: FormData i stávající čtení formulářů beze změny
 *   (u `disabled` je skryté pole také `disabled`, jako u nativního selectu se neodešle).
 * - `required` přidá nepojmenované kontrolní pole s nativním `required`, takže prázdný výběr zastaví
 *   odeslání formuláře jako dřív `<select required>`; do FormData nic nepřidá. Při neplatném odeslání
 *   přejde fokus na spouštěč (první neplatný výběr formuláře) a ten je neplatný, dokud se nevybere hodnota.
 *   Pod spouštěčem se ukáže hláška „Vyberte položku ze seznamu.“ (`FieldError`, `role="alert"`, odkaz
 *   z `aria-describedby`), pokud obalující `Field` nemá vlastní chybu.
 * - Hodnota mimo volby ukáže `allLabel`, je-li zadané (jako dřívější `EquipmentFilterCombobox`), jinak `placeholder`.
 * - `searchable` je výchozí `true`, když je voleb (bez `allLabel`) víc než 8. Hledá se bez diakritiky
 *   a bez ohledu na velikost písmen (`filterSelectOptions`, „mistnost“ najde „Místnost“).
 * - Klávesnice (cmdk): šipky, Home/End, Enter vybere, Escape zavře a vrátí fokus na spouštěč (Radix).
 *   Šipka dolů/nahoru na spouštěči seznam otevře. Psaní na zavřeném spouštěči (`decideTriggerKey`):
 *   s hledáním otevře seznam se znakem v hledání, bez hledání vybírá podle předpony jako nativní select.
 *   Ctrl/Meta/Alt kombinace se ignorují a vim zkratky cmdk (Ctrl+K/J/N/P) jsou vypnuté: Ctrl+K patří
 *   globálnímu hledání aplikace.
 * - Ve `Field` se napojí přes `useFieldControl` stejně jako `Input` (id, aria-describedby, aria-invalid).
 * - Vzhled jen z proměnných `--mj-*` (žádné `dark:`), fokus kreslí téma (`:focus-visible`).
 * - `size="lg"` pro terénní obrazovky (vzor `tb-input`): spouštěč 48 px s linkou 2 px, písmo 16 px i v hledání
 *   (iOS při fokusu na pole s písmem pod 16 px přibližuje stránku) a volby s dotykovým cílem 44 px.
 *
 * Plovoucí vrstva a téma: Radix portál by obsah dal do `document.body`, tedy mimo `[data-module="majetek"]`
 * (bez proměnných `--mj-*` a písem modulu). Obsah se proto portáluje do **nejbližšího prvku tématu nad
 * spouštěčem** (`findThemeContainer`): otevřený nativní `<dialog>` (jinak by byl seznam pod top layer
 * a inertní), terénní panel (`[data-module-variant]`) nebo obal modulu. Dědí tak
 * proměnné, písma, tmavý režim (`.dark` na `<html>` platí pro celý dokument) i světlý terén. Pozice je
 * `fixed` (Radix Popper), takže ji neořízne `overflow` tabulky. Jen když spouštěč v žádném obalu není,
 * jde obsah do `body` a nese `data-module="majetek"` sám (proměnné a tmavý režim platí, písma ne).
 */

export type SelectOption = { value: string; label: string; group?: string; disabled?: boolean };

export type SelectProps = {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  allLabel?: string;
  searchable?: boolean;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /**
   * Povinnost jen pro čtečku (`aria-required` na spouštěči), bez nativní validace: nevznikne kontrolní
   * pole ani hláška „Vyberte položku ze seznamu.“. Pro formuláře, kde odeslání hlídá volající sám
   * (např. zablokované tlačítko). `required` dá `aria-required` také, navíc s nativní validací.
   */
  "aria-required"?: boolean;
  /** `md` (výchozí, 36 px) nebo `lg` pro terénní obrazovky (48 px, písmo 16 px, volby 44 px). */
  size?: SelectSize;
};

export type SelectSize = "md" | "lg";

/**
 * Třídy velikosti spouštěče, hledání a voleb (čistá funkce, testovaná zvlášť).
 * `leading-[22px]` patří až ZA velikost písma: tailwind-merge při `text-[…px]` zahodí dřívější `leading-*`
 * (proto není ve společném `TRIGGER`).
 */
export function selectSizeClasses(size: SelectSize): { trigger: string; triggerOk: string; search: string; item: string } {
  return size === "lg"
    ? {
        trigger: "h-12 border-2 text-[16px] leading-[22px]",
        triggerOk: "border-[color:var(--mj-ink)]",
        search: "h-11 text-[16px]",
        item: "min-h-11 py-2 text-[16px]",
      }
    : // Na telefonu (pod sm) spouštěč i hledání 16 px: iOS při fokusu pole pod 16 px přiblíží stránku.
      {
        trigger: "h-9 text-[15px] leading-[22px] max-sm:text-[16px]",
        triggerOk: "",
        search: "h-9 text-[14px] max-sm:text-[16px]",
        item: "py-1.5",
      };
}

/**
 * Hodnota, kterou má výběr nahlásit přes `onChange`, nebo `null`. Jako nativní select: opětovný výběr
 * už vybrané volby změnu nehlásí (volající mají na `onChange` vedlejší efekty, např. uložení nebo navigaci).
 */
export function selectChange(next: string, current: string): string | null {
  return next === current ? null : next;
}

/** Od kolika voleb je hledání ve výchozím stavu zapnuté (víc než tento počet). */
export const SELECT_SEARCH_THRESHOLD = 8;

/** Volby, jejichž popisek obsahuje dotaz (bez diakritiky a velikosti písmen). Prázdný dotaz vrátí vše. */
export function filterSelectOptions<T extends SelectOption>(options: readonly T[], query: string): T[] {
  const q = normalizeEquipmentSearch(query);
  if (!q) return [...options];
  return options.filter((option) => normalizeEquipmentSearch(option.label).includes(q));
}

/** Za sebou jdoucí volby se stejnou skupinou (pořadí voleb zůstává, jak ho dal volající). */
export function groupSelectOptions<T extends SelectOption>(options: readonly T[]): { group?: string; options: T[] }[] {
  const runs: { group?: string; options: T[] }[] = [];
  for (const option of options) {
    const last = runs[runs.length - 1];
    if (last && last.group === option.group) last.options.push(option);
    else runs.push({ group: option.group, options: [option] });
  }
  return runs;
}

/**
 * Kam se portáluje seznam: nejbližší otevřený nativní `<dialog>` (modální `showModal()` leží v top layer
 * a vše mimo něj je inertní, seznam musí být uvnitř), terénní prvek, nebo obal modulu.
 */
export const SELECT_PORTAL_SCOPE = 'dialog[open], [data-module-variant], [data-module="majetek"]';

/** Nejbližší prvek tématu nad spouštěčem (dialog, terénní panel nebo obal modulu), kam se portáluje seznam. */
export function findThemeContainer(el: Pick<Element, "closest"> | null): HTMLElement | null {
  return (el?.closest(SELECT_PORTAL_SCOPE) as HTMLElement | null) ?? null;
}

/** Po jaké prodlevě (ms) se předpona psaní na zavřeném výběru bez hledání vynuluje (jako nativní select). */
export const TYPEAHEAD_RESET_MS = 700;

export type TriggerKeyInput = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  searchable: boolean;
  /** Všechny volby včetně `allLabel`, v pořadí seznamu. */
  options: readonly SelectOption[];
  value: string;
  /** Dosud napsaná předpona a čas posledního znaku (výběr bez hledání). */
  buffer: string;
  lastTypedAt: number;
  now: number;
};

export type TriggerKeyAction =
  | { type: "none" }
  | { type: "open"; query: string }
  | { type: "select"; value: string; buffer: string }
  | { type: "typeahead"; buffer: string };

/** Tisknutelný znak bez modifikátoru (mezera ne: ta tlačítko otevírá a zavírá). */
function isPrintableKey(key: string): boolean {
  return [...key].length === 1 && key !== " ";
}

/**
 * Co udělá klávesa na **zavřeném** spouštěči (čistá funkce, testovaná zvlášť):
 * - Ctrl/Meta/Alt kombinace nic (globální Ctrl+K), mezera, Enter a ostatní nechá výchozímu chování tlačítka;
 * - šipka dolů/nahoru seznam otevře;
 * - tisknutelný znak: s hledáním otevře seznam se znakem v hledání, bez hledání vybere dostupnou volbu,
 *   jejíž popisek (bez diakritiky) začíná napsanou předponou (předpona se nuluje po `TYPEAHEAD_RESET_MS`).
 *   Jeden znak nebo opakovaný stejný znak hledá od volby za aktuální a pokračuje od začátku (přepíná mezi
 *   volbami na to písmeno), delší předpona hledá od začátku seznamu — jako nativní select.
 */
export function decideTriggerKey(input: TriggerKeyInput): TriggerKeyAction {
  const { key } = input;
  if (input.ctrlKey || input.metaKey || input.altKey) return { type: "none" };
  if (key === "ArrowDown" || key === "ArrowUp") return { type: "open", query: "" };
  if (!isPrintableKey(key)) return { type: "none" };
  if (input.searchable) return { type: "open", query: key };

  const buffer = (input.now - input.lastTypedAt <= TYPEAHEAD_RESET_MS ? input.buffer : "") + key;
  const prefix = normalizeEquipmentSearch(buffer);
  const enabled = input.options.filter((option) => !option.disabled);
  const startsWith = (option: SelectOption, p: string) => normalizeEquipmentSearch(option.label).startsWith(p);

  const chars = [...prefix];
  if (chars.length >= 1 && chars.every((c) => c === chars[0])) {
    // Jeden znak (i po prodlevě) nebo opakovaný stejný znak: hledá se od volby za aktuálně vybranou
    // a na konci seznamu se pokračuje od začátku, jako u nativního selectu.
    const current = enabled.findIndex((option) => option.value === input.value);
    for (let step = 1; step <= enabled.length; step++) {
      const option = enabled[(current + step + enabled.length) % enabled.length];
      if (startsWith(option, chars[0])) return { type: "select", value: option.value, buffer };
    }
    return { type: "typeahead", buffer };
  }

  const match = prefix ? enabled.find((option) => startsWith(option, prefix)) : undefined;
  return match ? { type: "select", value: match.value, buffer } : { type: "typeahead", buffer };
}

/**
 * Po neplatném odeslání formuláře si fokus vezme jen první neplatný výběr daného formuláře
 * (prohlížeč pošle `invalid` všem neplatným polím najednou). Pole mimo formulář si fokus vezme vždy.
 */
export function claimInvalidFocus(claimed: WeakSet<object>, form: object | null): boolean {
  if (form === null) return true;
  if (claimed.has(form)) return false;
  claimed.add(form);
  return true;
}

/** Hláška prázdného povinného výběru (místo bubliny prohlížeče u nativního `<select required>`). */
export const REQUIRED_SELECT_MESSAGE = "Vyberte položku ze seznamu.";

/**
 * Id vlastní hlášky prázdného povinného výběru, nebo `null`, když se nekreslí: výběr nechybí, nebo
 * obalující `Field` už ukazuje svou chybu (druhá hláška by se jen opakovala).
 */
export function requiredMessageId(input: { missing: boolean; fieldHasError: boolean; baseId: string }): string | null {
  return input.missing && !input.fieldHasError ? `${input.baseId}-required` : null;
}

/** Hláška pod spouštěčem: `FieldError` sady (ikona, barva chyby, `role="alert"`). */
export function SelectRequiredMessage({ id }: { id: string }) {
  return (
    <FieldError id={id} className="mt-1.5">
      {REQUIRED_SELECT_MESSAGE}
    </FieldError>
  );
}

/**
 * Formuláře, v nichž si fokus po neplatném odeslání už vzal některý prvek sady (uvolní se po dokončení
 * události). Sdílí ho Select i DateInput, aby fokus dostal jen první neplatný prvek formuláře.
 */
export const invalidFocusClaims = new WeakSet<object>();

const TRIGGER =
  "box-border inline-flex w-full min-w-0 items-center justify-between gap-2 rounded-[var(--mj-radius-md)] border " +
  "bg-[var(--mj-surface-raised)] px-3 text-left text-[var(--mj-ink)] cursor-pointer " +
  "disabled:cursor-not-allowed disabled:opacity-60";
const TRIGGER_OK = "border-[color:var(--mj-line-strong)] focus:border-[color:var(--mj-ink)] data-[state=open]:border-[color:var(--mj-ink)]";
const TRIGGER_INVALID = "border-[color:var(--mj-danger)]";

const CONTENT =
  "z-50 box-border min-w-[max(var(--radix-popover-trigger-width),10rem)] max-w-[min(32rem,calc(100vw_-_16px))] " +
  "rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] text-[var(--mj-ink)] " +
  "shadow-[var(--mj-shadow-pop)] font-[family-name:var(--mj-font-body)] text-[14px] leading-5";

const ITEM =
  "flex cursor-pointer select-none items-center gap-2 rounded-[var(--mj-radius-sm)] px-2 text-[var(--mj-ink)] " +
  "data-[selected=true]:bg-[var(--mj-surface-sunken)] " +
  "data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50";

const GROUP =
  "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 " +
  "[&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:leading-4 [&_[cmdk-group-heading]]:font-bold " +
  "[&_[cmdk-group-heading]]:text-[var(--mj-ink-muted)]";

const noop = () => undefined;

export function Select({
  options,
  value,
  onChange,
  id,
  name,
  placeholder,
  allLabel,
  searchable,
  required = false,
  disabled = false,
  invalid,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  "aria-required": ariaRequired,
  size = "md",
}: SelectProps) {
  const sized = selectSizeClasses(size);
  /**
   * Prázdný povinný výběr při pokusu o odeslání (událost `invalid` kontrolního pole): spouštěč je
   * neplatný (aria-invalid, červený okraj), dokud se nevybere hodnota.
   */
  const [requiredMissing, setRequiredMissing] = useState(false);
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    // Úprava stavu při renderu (vzor Reactu „adjusting state on prop change“): vybraná hodnota chybu zruší.
    setSeenValue(value);
    if (value !== "") setRequiredMissing(false);
  }
  const showRequiredMissing = required && requiredMissing && value === "";
  const fieldHasError = useFieldHasError(id);
  const autoId = useId();
  // Jen id spouštěče (vlastní nebo htmlFor z Field), než se sestaví aria-describedby s id hlášky.
  const fieldControlId = useFieldControl({ id }).id;
  // Vlastní hláška jen bez chyby z Field; spouštěč na ni odkazuje přes aria-describedby.
  const messageId = requiredMessageId({ missing: showRequiredMissing, fieldHasError, baseId: fieldControlId ?? autoId });
  const { invalid: isInvalid, ...aria } = useFieldControl({
    id,
    invalid: Boolean(invalid) || showRequiredMissing,
    "aria-describedby": [ariaDescribedBy, messageId].filter(Boolean).join(" ") || undefined,
    "aria-required": required || ariaRequired ? true : undefined,
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  /** Klíč zvýrazněné volby v cmdk (ne hodnota: hodnota "" by pro cmdk znamenala „nic“). */
  const [active, setActive] = useState("");
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** Předpona psaní na zavřeném výběru bez hledání (type-ahead) a čas posledního znaku. */
  const typeahead = useRef({ buffer: "", at: 0 });
  const searchRef = useRef<HTMLInputElement>(null);
  const commandRef = useRef<HTMLDivElement>(null);

  const keyed = useMemo(() => {
    const all: SelectOption[] = allLabel !== undefined ? [{ value: "", label: allLabel }, ...options] : options;
    return all.map((option, index) => ({ ...option, key: `o${index}` }));
  }, [options, allLabel]);

  const selected = keyed.find((option) => option.value === value) ?? null;
  const isSearchable = searchable ?? options.length > SELECT_SEARCH_THRESHOLD;
  const visible = isSearchable ? filterSelectOptions(keyed, query) : keyed;
  // Hodnota mimo volby: se `allLabel` ukáže „Vše“ (jako dřívější EquipmentFilterCombobox), jinak placeholder.
  const showsPlaceholder = !selected && allLabel === undefined;
  const display = selected?.label ?? allLabel ?? placeholder ?? "";
  const listLabel = ariaLabel ?? placeholder ?? "Výběr";

  const changeOpen = (next: boolean, initialQuery = "") => {
    if (next) {
      setContainer(findThemeContainer(triggerRef.current));
      setQuery(initialQuery);
      setActive(selected && !selected.disabled ? selected.key : "");
    }
    setOpen(next);
  };

  const pick = (next: string) => {
    const change = selectChange(next, value);
    if (change !== null) onChange(change);
    setOpen(false);
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (open) {
      // Seznam se právě otevřel psaním, ale fokus ještě nepřešel do hledání: znak nepropadne.
      if (isSearchable && !event.ctrlKey && !event.metaKey && !event.altKey && isPrintableKey(event.key)) {
        event.preventDefault();
        setQuery((q) => q + event.key);
      }
      return;
    }
    const now = Date.now();
    const action = decideTriggerKey({
      key: event.key,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      searchable: isSearchable,
      options: keyed,
      value,
      buffer: typeahead.current.buffer,
      lastTypedAt: typeahead.current.at,
      now,
    });
    if (action.type === "none") return;
    event.preventDefault();
    if (action.type === "open") {
      changeOpen(true, action.query);
      return;
    }
    typeahead.current = { buffer: action.buffer, at: now };
    if (action.type === "select") {
      const change = selectChange(action.value, value);
      if (change !== null) onChange(change);
    }
  };

  const onRequiredInvalid = (event: FormEvent<HTMLInputElement>) => {
    // Bez bubliny prohlížeče u neviditelného pole: fokus na spouštěč a neplatný stav, dokud se nevybere.
    event.preventDefault();
    setRequiredMissing(true);
    const form = event.currentTarget.form;
    if (claimInvalidFocus(invalidFocusClaims, form)) {
      triggerRef.current?.focus();
      if (form) setTimeout(() => invalidFocusClaims.delete(form), 0);
    }
  };

  return (
    <div className="relative w-full min-w-0">
      <Popover.Root open={open} onOpenChange={changeOpen}>
        <Popover.Trigger
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          {...aria}
          disabled={disabled}
          onKeyDown={onTriggerKeyDown}
          className={cn(TRIGGER, sized.trigger, isInvalid ? TRIGGER_INVALID : cn(TRIGGER_OK, sized.triggerOk))}
        >
          <span className={cn("min-w-0 truncate", showsPlaceholder ? "text-[var(--mj-ink-muted)]" : null)}>{display}</span>
          <ChevronDown size={16} strokeWidth={2} aria-hidden="true" className="shrink-0 text-[var(--mj-ink-muted)]" />
        </Popover.Trigger>
        <Popover.Portal container={container ?? undefined}>
          <Popover.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            aria-label={listLabel}
            data-module={container ? undefined : "majetek"}
            className={CONTENT}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              const search = searchRef.current;
              if (isSearchable && search) {
                search.focus();
                // Kurzor za znak napsaný na spouštěči, další psaní pokračuje za ním.
                const end = search.value.length;
                search.setSelectionRange(end, end);
              } else {
                commandRef.current?.focus();
              }
            }}
          >
            <Command
              ref={commandRef}
              // Popisek pole hledání (cmdk ho dá na vstup přes aria-labelledby); odlišný od spouštěče.
              label={`${listLabel} – hledat`}
              shouldFilter={false}
              vimBindings={false}
              value={active}
              onValueChange={setActive}
              className="outline-none"
            >
              {isSearchable ? (
                <div className="flex items-center gap-2 border-b border-[color:var(--mj-line)] px-3">
                  <Search size={16} strokeWidth={2} aria-hidden="true" className="shrink-0 text-[var(--mj-ink-muted)]" />
                  <Command.Input
                    ref={searchRef}
                    value={query}
                    onValueChange={setQuery}
                    placeholder={placeholder ?? "Hledat…"}
                    className={cn("w-full min-w-0 bg-transparent text-[var(--mj-ink)] placeholder:text-[var(--mj-ink-muted)]", sized.search)}
                  />
                </div>
              ) : null}
              <Command.List label={listLabel} className="max-h-[min(14rem,var(--radix-popover-content-available-height))] overflow-y-auto p-1">
                <Command.Empty className="px-2 py-1.5 text-[var(--mj-ink-muted)]">Nic nenalezeno</Command.Empty>
                {groupSelectOptions(visible).map((run) => {
                  const items = run.options.map((option) => (
                    <Command.Item
                      key={option.key}
                      value={option.key}
                      disabled={option.disabled}
                      onSelect={() => pick(option.value)}
                      className={cn(ITEM, sized.item, option.value === value ? "font-bold" : null)}
                    >
                      <Check
                        size={16}
                        strokeWidth={2}
                        aria-hidden="true"
                        className={cn("shrink-0", option.value === value ? "opacity-100" : "opacity-0")}
                      />
                      <span className="min-w-0 whitespace-nowrap">{option.label}</span>
                    </Command.Item>
                  ));
                  return run.group !== undefined ? (
                    <Command.Group key={`g-${run.options[0].key}`} heading={run.group} className={GROUP}>
                      {items}
                    </Command.Group>
                  ) : (
                    items
                  );
                })}
              </Command.List>
            </Command>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {messageId ? <SelectRequiredMessage id={messageId} /> : null}
      {name !== undefined ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
      {required ? (
        // Kontrolní pole pro nativní validaci (prázdný výběr zastaví odeslání), bez name: do FormData nic nepřidá.
        // Při `invalid` se bublina prohlížeče potlačí, fokus jde na spouštěč a ten ukáže neplatný stav.
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={noop}
          onInvalid={onRequiredInvalid}
          disabled={disabled}
          className="pointer-events-none absolute bottom-0 left-0 h-px w-full opacity-0"
        />
      ) : null}
    </div>
  );
}
