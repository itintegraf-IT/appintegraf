import { EQUIPMENT_ITEM_STATUS, isEquipmentAssignedStatus } from "@/lib/equipment-status";

import type { BadgeTone } from "./ui/Badge";

/**
 * Tón stavového štítku (`Badge`) pro stav položky (`equipment_items.status`), podle artboardu Main:
 * skladem neutrální, přiřazeno info (i legacy `p_i_azeno`), servis varování, vyřazeno neutrální.
 * Text štítku zůstává hodnota stavu jako dřív; tón jen doplňuje barvu.
 */
export function equipmentStatusTone(status: string | null | undefined): BadgeTone {
  if (isEquipmentAssignedStatus(status)) return "info";
  if (status === EQUIPMENT_ITEM_STATUS.SERVIS) return "warning";
  return "neutral";
}

/**
 * Tón štítku stavu požadavku na techniku (hodnoty z `lib/equipment-request-labels.ts`; sdílený soubor
 * s třídami Tailwindu se nemění, obarvení řeší modul zde).
 */
const REQUEST_TONES: Record<string, BadgeTone> = {
  nov_: "warning",
  cek_na_schv_len_: "info",
  schv_leno: "success",
  zam_tnuto: "danger",
  odlo_eno: "neutral",
  vy__zeno: "success",
};

export function requestStatusTone(status: string): BadgeTone {
  return REQUEST_TONES[status] ?? "neutral";
}
