"use client";

import * as Popover from "@radix-ui/react-popover";
import { CalendarDays } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { DayPicker, type Matcher } from "react-day-picker";
import { cs } from "react-day-picker/locale";

import { cn } from "@/lib/utils";

import { dateToIso, formatCzDate, isoToDate, parseCzDate } from "./date-cz";
import { FieldError, useFieldControl, useFieldHasError } from "./Field";
import { claimInvalidFocus, findThemeContainer, invalidFocusClaims } from "./Select";

/**
 * Český výběr data (náhrada nativního `<input type="date">`).
 *
 * - `value` a `onChange` pracují s ISO `YYYY-MM-DD` (prázdno `""`), stejně jako `input[type=date].value`.
 *   S `name` vyrenderuje `<input type="hidden" name value>` s ISO hodnotou: FormData beze změny
 *   (u `disabled` je skryté pole také `disabled` a neodešle se, jako nativní pole).
 * - Textové pole přijímá ruční zápis „1. 10. 2026“, „1.10.2026“ i „01.10.2026“ (`parseCzDate`). Platný
 *   zápis se propíše hned při psaní; Tab (opuštění pole) nebo Enter zápis potvrdí (`commitDateText`):
 *   platný sjednotí na „1. 10. 2026“, neplatný nastaví hodnotu `""` (jako nativní pole s nedopsaným
 *   datem), text nechá k opravě a ukáže hlášku „Zadejte datum ve tvaru 1. 10. 2026.“.
 * - Neplatný text má `setCustomValidity`, takže formulář bez `noValidate` se neodešle (jako nativní
 *   pole s nedopsaným datem). `required` je nativní `required` textového pole. Při neplatném odeslání
 *   se bublina prohlížeče potlačí, fokus přejde na první neplatný prvek sady ve formuláři a ukáže se
 *   hláška: „Vyplňte datum.“ (prázdné povinné pole) nebo „Zadejte datum ve tvaru 1. 10. 2026.“.
 *   Hláška je `FieldError` (`role="alert"`) propojená přes `aria-describedby`; když obalující `Field`
 *   ukazuje vlastní chybu, nekreslí se (žádné opakování).
 * - Tlačítko s ikonou otevře `react-day-picker` (česky, týden od pondělí, `dayPickerConfig`)
 *   v Radix Popoveru. Šipka dolů (i Alt+šipka dolů) v textovém poli kalendář otevře. V kalendáři
 *   šipky, PageUp/PageDown, Home/End a Enter (react-day-picker); Escape zavře. Po výběru dne nebo
 *   Escape se fokus vrátí do textového pole. `min`/`max` zakážou dny mimo rozsah v kalendáři
 *   (ručně zapsané datum mimo rozsah se přijme jako u nativního pole; kontroluje ho formulář).
 * - Ve `Field` se napojí přes `useFieldControl` (id, aria-describedby, aria-invalid, aria-required).
 * - Vzhled jen z proměnných `--mj-*` (žádné `dark:`), fokus kreslí téma (`:focus-visible`).
 * - Kalendář se portáluje do nejbližšího prvku tématu (`findThemeContainer`, jako Select): otevřený
 *   `<dialog>`, terénní panel nebo obal modulu; jen mimo ně jde do `body` s `data-module="majetek"`.
 */

export type DateInputProps = {
  value: string;
  onChange: (iso: string) => void;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  min?: string;
  max?: string;
  "aria-describedby"?: string;
};

/** Hláška prázdného povinného pole (místo bubliny prohlížeče u nativního `required`). */
export const REQUIRED_DATE_MESSAGE = "Vyplňte datum.";
/** Hláška neplatného ručního zápisu. */
export const INVALID_DATE_MESSAGE = "Zadejte datum ve tvaru 1. 10. 2026.";

/**
 * Potvrzení ručního zápisu (Tab, Enter): prázdno → `""` bez chyby; platný → ISO a sjednocený text;
 * neplatný → hodnota `""` (jako nativní pole s nedopsaným datem) a text zůstane k opravě.
 */
export function commitDateText(text: string): { iso: string; text: string; invalid: boolean } {
  if (text.trim() === "") return { iso: "", text: "", invalid: false };
  const iso = parseCzDate(text);
  return iso ? { iso, text: formatCzDate(iso), invalid: false } : { iso: "", text, invalid: true };
}

/**
 * Text pole po změně `value` zvenku: text, který hodnotu už vyjadřuje (i rozepsaný jinak), a neplatný
 * text u prázdné hodnoty zůstanou; jinak se text nastaví podle hodnoty (kalendář, vynulování formuláře).
 */
export function textForValue(text: string, value: string): string {
  const parsed = parseCzDate(text);
  if (value === "" ? parsed === null : parsed === value) return text;
  return formatCzDate(value);
}

export type DateKeyInput = { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean };

/**
 * Co udělá klávesa v textovém poli: šipka dolů (i s Alt, jako nativní pole) otevře kalendář, Enter
 * potvrdí zápis (výchozí chování Enteru, tedy odeslání formuláře, zůstává). Ctrl/Meta kombinace nic
 * (Ctrl+K patří globálnímu hledání aplikace).
 */
export function decideDateKey(input: DateKeyInput): "open" | "commit" | "none" {
  if (input.ctrlKey || input.metaKey) return "none";
  if (input.key === "ArrowDown") return "open";
  if (input.key === "Enter" && !input.altKey) return "commit";
  return "none";
}

export type DayPickerConfig = {
  locale: typeof cs;
  weekStartsOn: 1;
  selected: Date | undefined;
  defaultMonth: Date;
  disabled: Matcher[];
  labels: { labelWeekday: (date: Date) => string };
};

const WEEKDAY_FORMAT = new Intl.DateTimeFormat("cs-CZ", { weekday: "long" });

/** Celý český název dne v týdnu („pondělí“): popisek záhlaví sloupce kalendáře pro čtečky. */
export function czWeekdayName(date: Date): string {
  return WEEKDAY_FORMAT.format(date);
}

/**
 * Nastavení react-day-picker: česky (`locale` cs včetně popisků pro čtečky), týden od pondělí, vybraný
 * den podle hodnoty, dny mimo `min`/`max` zakázané. Otevře se měsíc hodnoty, jinak dnešek omezený
 * na rozsah `min`–`max`.
 */
export function dayPickerConfig(input: { value: string; min?: string; max?: string; today?: Date }): DayPickerConfig {
  const selected = isoToDate(input.value);
  const minDate = input.min ? isoToDate(input.min) : undefined;
  const maxDate = input.max ? isoToDate(input.max) : undefined;
  const now = input.today ?? new Date();
  let fallback = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (maxDate && fallback > maxDate) fallback = maxDate;
  if (minDate && fallback < minDate) fallback = minDate;
  const disabled: Matcher[] = [];
  if (minDate) disabled.push({ before: minDate });
  if (maxDate) disabled.push({ after: maxDate });
  return {
    locale: cs,
    weekStartsOn: 1,
    selected,
    defaultMonth: selected ?? fallback,
    disabled,
    labels: { labelWeekday: czWeekdayName },
  };
}

/**
 * Vlastní hláška pod polem, nebo `null`: neplatný zápis má přednost před prázdným povinným polem;
 * s chybou z obalujícího `Field` se nekreslí (opakovala by se).
 */
export function dateMessage(input: { textInvalid: boolean; requiredMissing: boolean; fieldHasError: boolean }): string | null {
  if (input.fieldHasError) return null;
  if (input.textInvalid) return INVALID_DATE_MESSAGE;
  if (input.requiredMissing) return REQUIRED_DATE_MESSAGE;
  return null;
}

/** Hláška pod polem: `FieldError` sady (ikona, barva chyby, `role="alert"`). */
export function DateMessage({ id, children }: { id: string; children: ReactNode }) {
  return (
    <FieldError id={id} className="mt-1.5">
      {children}
    </FieldError>
  );
}

const CONTROL =
  "box-border h-9 w-full min-w-0 rounded-[var(--mj-radius-md)] border bg-[var(--mj-surface-raised)] pl-3 pr-10 " +
  "text-[15px] leading-[22px] tabular-nums text-[var(--mj-ink)] placeholder:text-[var(--mj-ink-muted)] " +
  "disabled:cursor-not-allowed disabled:opacity-60";
const CONTROL_OK = "border-[color:var(--mj-line-strong)] focus:border-[color:var(--mj-ink)]";
const CONTROL_INVALID = "border-[color:var(--mj-danger)]";

const BUTTON =
  "absolute right-0 top-0 inline-flex h-9 w-9 items-center justify-center rounded-[var(--mj-radius-md)] " +
  "text-[var(--mj-ink-muted)] cursor-pointer hover:text-[var(--mj-ink)] disabled:cursor-not-allowed disabled:opacity-60";

const CONTENT =
  "z-50 box-border rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] " +
  "text-[var(--mj-ink)] shadow-[var(--mj-shadow-pop)] font-[family-name:var(--mj-font-body)] text-[14px] leading-5";

const NAV_BUTTON =
  "inline-flex h-9 w-9 items-center justify-center rounded-[var(--mj-radius-md)] text-[var(--mj-ink)] cursor-pointer " +
  "hover:bg-[var(--mj-surface-sunken)] aria-disabled:cursor-not-allowed aria-disabled:opacity-40";

/** Třídy react-day-picker (bez jeho výchozího CSS): mřížka 7 × 36 px, vybraný den neutrálně (ne červeně). */
const DAY_PICKER_CLASSES = {
  root: "p-3",
  months: "relative",
  month: "flex flex-col gap-1",
  month_caption: "flex h-9 items-center justify-center px-10",
  caption_label: "inline-block text-[14px] font-bold first-letter:uppercase",
  nav: "absolute inset-x-0 top-0 flex items-center justify-between",
  button_previous: NAV_BUTTON,
  button_next: NAV_BUTTON,
  chevron: "h-4 w-4 fill-current",
  month_grid: "border-collapse",
  weekdays: "",
  weekday: "h-8 w-9 p-0 text-center text-[12px] font-bold text-[var(--mj-ink-muted)]",
  weeks: "",
  week: "",
  day: "p-0 text-center",
  day_button:
    "h-9 w-9 rounded-[var(--mj-radius-md)] text-[14px] tabular-nums text-[var(--mj-ink)] cursor-pointer " +
    "hover:bg-[var(--mj-surface-sunken)] disabled:cursor-not-allowed",
  selected:
    "[&>button]:bg-[var(--mj-ink)] [&>button]:text-[var(--mj-surface-raised)] [&>button]:font-bold " +
    "[&>button:hover]:bg-[var(--mj-ink)]",
  today: "[&>button]:font-bold [&>button]:underline [&>button]:underline-offset-4",
  outside: "[&>button]:text-[var(--mj-ink-muted)]",
  disabled: "[&>button]:opacity-40 [&>button:hover]:bg-transparent",
  hidden: "invisible",
};

/**
 * Záhlaví dnů v týdnu. Výchozí `Weekdays` react-day-picker má `<thead aria-hidden>`, takže čtečka sloupce
 * nepojmenuje; tady zůstává přístupné: viditelná zkratka „po“, `aria-label` s celým názvem („pondělí“).
 */
function WeekdaysHeader(props: ComponentProps<"tr">) {
  return (
    <thead>
      <tr {...props} />
    </thead>
  );
}

const DAY_PICKER_COMPONENTS = { Weekdays: WeekdaysHeader };

/** Kalendář (react-day-picker) v plovoucí vrstvě DateInput: česky, od pondělí, přístupné záhlaví dnů. */
export function DateCalendar({ config, onSelect }: { config: DayPickerConfig; onSelect: (date: Date) => void }) {
  return (
    <DayPicker
      mode="single"
      required
      autoFocus
      showOutsideDays
      locale={config.locale}
      labels={config.labels}
      weekStartsOn={config.weekStartsOn}
      selected={config.selected}
      defaultMonth={config.defaultMonth}
      disabled={config.disabled}
      onSelect={onSelect}
      classNames={DAY_PICKER_CLASSES}
      components={DAY_PICKER_COMPONENTS}
    />
  );
}

export function DateInput({
  value,
  onChange,
  id,
  name,
  required = false,
  disabled = false,
  invalid,
  min,
  max,
  "aria-describedby": ariaDescribedBy,
}: DateInputProps) {
  const [text, setText] = useState(() => formatCzDate(value));
  /** Neplatný ruční zápis po potvrzení (Tab, Enter) nebo po pokusu o odeslání. */
  const [textInvalid, setTextInvalid] = useState(false);
  /** Prázdné povinné pole při pokusu o odeslání (událost `invalid`), dokud se datum nevyplní. */
  const [requiredMissing, setRequiredMissing] = useState(false);
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    // Úprava stavu při renderu (vzor Reactu „adjusting state on prop change“): text podle nové hodnoty,
    // vyplněné datum ruší obě chyby.
    setSeenValue(value);
    const nextText = textForValue(text, value);
    if (nextText !== text) setText(nextText);
    if (value !== "") {
      setTextInvalid(false);
      setRequiredMissing(false);
    }
  }

  const showRequiredMissing = required && requiredMissing && value === "";
  const fieldHasError = useFieldHasError(id);
  const autoId = useId();
  const fieldControlId = useFieldControl({ id }).id;
  const message = dateMessage({ textInvalid, requiredMissing: showRequiredMissing, fieldHasError });
  const messageId = message ? `${fieldControlId ?? autoId}-date-error` : null;
  const { invalid: isInvalid, ...aria } = useFieldControl({
    id,
    invalid: Boolean(invalid) || textInvalid || showRequiredMissing,
    "aria-describedby": [ariaDescribedBy, messageId].filter(Boolean).join(" ") || undefined,
  });

  const [open, setOpen] = useState(false);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Po výběru dne nebo Escape se fokus vrací do textového pole (ne na tlačítko kalendáře). */
  const focusTextOnClose = useRef(false);

  // Neplatný text blokuje odeslání formuláře (bez noValidate), jako nativní pole s nedopsaným datem.
  useEffect(() => {
    inputRef.current?.setCustomValidity(text.trim() !== "" && parseCzDate(text) === null ? INVALID_DATE_MESSAGE : "");
  }, [text]);

  const emit = (iso: string) => {
    if (iso !== value) onChange(iso);
  };

  const commit = () => {
    const result = commitDateText(text);
    setText(result.text);
    setTextInvalid(result.invalid);
    emit(result.iso);
  };

  const onTextChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    setText(next);
    const iso = parseCzDate(next);
    event.target.setCustomValidity(next.trim() !== "" && iso === null ? INVALID_DATE_MESSAGE : "");
    // Platný nebo smazaný zápis se propíše hned (jako nativní pole); rozepsaný až při potvrzení.
    if (iso !== null) {
      setTextInvalid(false);
      emit(iso);
    } else if (next.trim() === "") {
      setTextInvalid(false);
      emit("");
    }
  };

  const changeOpen = (next: boolean) => {
    if (next) {
      setContainer(findThemeContainer(anchorRef.current));
      focusTextOnClose.current = false;
    }
    setOpen(next);
  };

  const onTextKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const action = decideDateKey(event);
    if (action === "commit") commit();
    if (action === "open" && !disabled) {
      event.preventDefault();
      commit();
      changeOpen(true);
    }
  };

  const onInvalid = (event: FormEvent<HTMLInputElement>) => {
    // Bez bubliny prohlížeče: vlastní hláška u pole a fokus na první neplatný prvek sady ve formuláři.
    event.preventDefault();
    const input = event.currentTarget;
    if (input.validity.valueMissing) setRequiredMissing(true);
    if (input.validity.customError) setTextInvalid(true);
    const form = input.form;
    if (claimInvalidFocus(invalidFocusClaims, form)) {
      input.focus();
      if (form) setTimeout(() => invalidFocusClaims.delete(form), 0);
    }
  };

  const config = dayPickerConfig({ value, min, max });

  const pick = (date: Date) => {
    const iso = dateToIso(date);
    setText(formatCzDate(iso));
    setTextInvalid(false);
    emit(iso);
    focusTextOnClose.current = true;
    setOpen(false);
  };

  return (
    <div className="relative w-full min-w-0" data-date-input="">
      <Popover.Root open={open} onOpenChange={changeOpen}>
        <Popover.Anchor asChild>
          <div ref={anchorRef} className="relative">
            <input
              ref={inputRef}
              type="text"
              autoComplete="off"
              placeholder="d. m. rrrr"
              {...aria}
              value={text}
              required={required}
              disabled={disabled}
              onChange={onTextChange}
              onBlur={commit}
              onKeyDown={onTextKeyDown}
              onInvalid={onInvalid}
              className={cn(CONTROL, isInvalid ? CONTROL_INVALID : CONTROL_OK)}
            />
            <Popover.Trigger type="button" aria-label="Otevřít kalendář" disabled={disabled} className={BUTTON}>
              <CalendarDays size={16} strokeWidth={2} aria-hidden="true" />
            </Popover.Trigger>
          </div>
        </Popover.Anchor>
        <Popover.Portal container={container ?? undefined}>
          <Popover.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            aria-label="Kalendář"
            data-module={container ? undefined : "majetek"}
            className={CONTENT}
            // Fokus si vezme den v kalendáři (autoFocus react-day-picker), ne první tlačítko obsahu.
            onOpenAutoFocus={(event) => event.preventDefault()}
            onEscapeKeyDown={() => {
              focusTextOnClose.current = true;
            }}
            onCloseAutoFocus={(event) => {
              if (!focusTextOnClose.current) return;
              event.preventDefault();
              inputRef.current?.focus();
            }}
          >
            <DateCalendar config={config} onSelect={pick} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {message && messageId ? <DateMessage id={messageId}>{message}</DateMessage> : null}
      {name !== undefined ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
    </div>
  );
}
