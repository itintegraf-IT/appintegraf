"use client";

import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronDown, Search } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { normalizeEquipmentSearch } from "../equipment-search";
import { useFieldControl } from "./Field";

/**
 * Výběr jedné hodnoty s vyhledáváním (náhrada nativního `<select>` a dřívějšího `EquipmentFilterCombobox`).
 *
 * - Prázdná hodnota `""` znamená „nevybráno / Vše“. Se zadaným `allLabel` je první volbou s hodnotou `""`.
 * - S `name` vyrenderuje `<input type="hidden" name value>`: FormData i stávající čtení formulářů beze změny
 *   (u `disabled` je skryté pole také `disabled`, jako u nativního selectu se neodešle).
 * - `required` přidá nepojmenované kontrolní pole s nativním `required`, takže prázdný výběr zastaví
 *   odeslání formuláře jako dřív `<select required>`; do FormData nic nepřidá.
 * - `searchable` je výchozí `true`, když je voleb (bez `allLabel`) víc než 8. Hledá se bez diakritiky
 *   a bez ohledu na velikost písmen (`filterSelectOptions`, „mistnost“ najde „Místnost“).
 * - Klávesnice (cmdk): šipky, Home/End, Enter vybere, Escape zavře a vrátí fokus na spouštěč (Radix).
 *   Šipka dolů/nahoru na spouštěči seznam otevře. Vim zkratky cmdk (Ctrl+K/J/N/P) jsou vypnuté,
 *   Ctrl+K patří globálnímu hledání aplikace.
 * - Ve `Field` se napojí přes `useFieldControl` stejně jako `Input` (id, aria-describedby, aria-invalid).
 * - Vzhled jen z proměnných `--mj-*` (žádné `dark:`), fokus kreslí téma (`:focus-visible`).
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
};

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

const TRIGGER =
  "box-border inline-flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-[var(--mj-radius-md)] border " +
  "bg-[var(--mj-surface-raised)] px-3 text-left text-[15px] leading-[22px] text-[var(--mj-ink)] cursor-pointer " +
  "disabled:cursor-not-allowed disabled:opacity-60";
const TRIGGER_OK = "border-[color:var(--mj-line-strong)] focus:border-[color:var(--mj-ink)] data-[state=open]:border-[color:var(--mj-ink)]";
const TRIGGER_INVALID = "border-[color:var(--mj-danger)]";

const CONTENT =
  "z-50 box-border min-w-[max(var(--radix-popover-trigger-width),10rem)] max-w-[min(32rem,calc(100vw_-_16px))] " +
  "rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] text-[var(--mj-ink)] " +
  "shadow-[var(--mj-shadow-pop)] font-[family-name:var(--mj-font-body)] text-[14px] leading-5";

const ITEM =
  "flex cursor-pointer select-none items-center gap-2 rounded-[var(--mj-radius-sm)] px-2 py-1.5 text-[var(--mj-ink)] " +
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
}: SelectProps) {
  const { invalid: isInvalid, ...aria } = useFieldControl({
    id,
    invalid,
    "aria-describedby": ariaDescribedBy,
    "aria-required": required ? true : undefined,
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  /** Klíč zvýrazněné volby v cmdk (ne hodnota: hodnota "" by pro cmdk znamenala „nic“). */
  const [active, setActive] = useState("");
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const commandRef = useRef<HTMLDivElement>(null);

  const keyed = useMemo(() => {
    const all: SelectOption[] = allLabel !== undefined ? [{ value: "", label: allLabel }, ...options] : options;
    return all.map((option, index) => ({ ...option, key: `o${index}` }));
  }, [options, allLabel]);

  const selected = keyed.find((option) => option.value === value) ?? null;
  const isSearchable = searchable ?? options.length > SELECT_SEARCH_THRESHOLD;
  const visible = isSearchable ? filterSelectOptions(keyed, query) : keyed;
  const display = selected?.label ?? placeholder ?? "";
  const listLabel = ariaLabel ?? placeholder ?? "Výběr";

  const changeOpen = (next: boolean) => {
    if (next) {
      setContainer(findThemeContainer(triggerRef.current));
      setQuery("");
      setActive(selected && !selected.disabled ? selected.key : "");
    }
    setOpen(next);
  };

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (open || disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      changeOpen(true);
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
          className={cn(TRIGGER, isInvalid ? TRIGGER_INVALID : TRIGGER_OK)}
        >
          <span className={cn("min-w-0 truncate", selected ? null : "text-[var(--mj-ink-muted)]")}>{display}</span>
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
              (isSearchable ? searchRef.current : commandRef.current)?.focus();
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
                    className="h-9 w-full min-w-0 bg-transparent text-[14px] text-[var(--mj-ink)] placeholder:text-[var(--mj-ink-muted)]"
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
                      className={cn(ITEM, option.value === value ? "font-bold" : null)}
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
      {name !== undefined ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
      {required ? (
        // Kontrolní pole pro nativní validaci (prázdný výběr zastaví odeslání), bez name: do FormData nic nepřidá.
        // Leží pod spouštěčem, aby hlášení prohlížeče ukazovalo na výběr.
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={noop}
          disabled={disabled}
          className="pointer-events-none absolute bottom-0 left-0 h-px w-full opacity-0"
        />
      ) : null}
    </div>
  );
}
