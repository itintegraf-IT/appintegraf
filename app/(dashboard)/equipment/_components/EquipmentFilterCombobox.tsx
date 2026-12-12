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
    <div className="min-w-[9.5rem] font-normal">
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
