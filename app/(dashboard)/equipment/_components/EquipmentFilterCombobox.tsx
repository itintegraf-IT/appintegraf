"use client";

import { Select } from "./ui/Select";

export { normalizeEquipmentSearch } from "./equipment-search";

export type EquipmentFilterOption = { value: string; label: string };

/**
 * Filtr seznamu (skupina, osoba): tenký obal nad výběrem sady `Select` se stejnými props jako dřív.
 *
 * - První volba je vždy `allLabel` (výchozí „Vše“) s hodnotou `""`, `onChange` dostává stejné hodnoty.
 * - Hledání je zapnuté vždy (dřív textové pole), bez diakritiky; `placeholder` je popisek pole pro čtečku
 *   a zástupný text hledání.
 * - Aktivní filtr (vybraná hodnota, ne „Vše“) je vidět jako `Chip active` z artboardu Main: obal nese
 *   `data-active="true"` a spouštěč dostane plný okraj v barvě textu, tučné písmo a podbarvení `sunken`.
 *   Neutrální, ne červený. Hodnota a chování výběru se nemění.
 * - Písmo spouštěče se nedědí z hlavičky tabulky (`normal-case`, bez prostrkání), filtr stojí i v `TH`.
 */
export function EquipmentFilterCombobox({
  options,
  value,
  onChange,
  allLabel = "Vše",
  placeholder = "Filtrovat…",
}: {
  options: EquipmentFilterOption[];
  value: string;
  onChange: (value: string) => void;
  allLabel?: string;
  placeholder?: string;
}) {
  return (
    <div
      data-active={value ? "true" : undefined}
      className={
        "min-w-[9.5rem] font-normal normal-case tracking-normal " +
        "data-[active=true]:[&_[role=combobox]]:border-[color:var(--mj-ink)] " +
        "data-[active=true]:[&_[role=combobox]]:bg-[var(--mj-surface-sunken)] " +
        "data-[active=true]:[&_[role=combobox]]:font-bold"
      }
    >
      <Select
        options={options}
        value={value}
        onChange={onChange}
        allLabel={allLabel}
        placeholder={placeholder}
        aria-label={placeholder}
        searchable
      />
    </div>
  );
}
