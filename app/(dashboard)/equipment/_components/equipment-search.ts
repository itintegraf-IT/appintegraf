/**
 * Normalizace textu pro hledání v modulu Majetek: bez diakritiky, malými písmeny, bez okrajových mezer
 * („Místnost“ → „mistnost“).
 *
 * Veřejně se dál importuje z `EquipmentFilterCombobox.tsx` (re-export, stávající volající beze změny).
 * Implementace je v samostatném čistém souboru, aby ji výběr sady (`ui/Select.tsx`) mohl použít bez
 * kruhového importu (`EquipmentFilterCombobox` je obal nad `Select`).
 */
export function normalizeEquipmentSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
