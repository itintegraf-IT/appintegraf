"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import { CHOICE } from "./FormLayout";

const STORAGE_KEY = "equipment-movement-notify";

function readPreference(): boolean {
  try {
    return typeof window === "undefined" || window.sessionStorage.getItem(STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * Volba „poslat notifikaci o pohybu“ zapamatovaná pro relaci prohlížeče — terénní obrazovky
 * se neptají druhým oknem (window.confirm) u každého kusu.
 */
export function useMovementNotifyPreference(): [boolean, (value: boolean) => void] {
  const [notify, setNotify] = useState(readPreference);
  const update = (value: boolean) => {
    setNotify(value);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, value ? "1" : "0");
    } catch {
      /* soukromé okno — volba platí jen do obnovení stránky */
    }
  };
  return [notify, update];
}

/**
 * Zaškrtávátko „Poslat notifikaci…“ (Sken, Přesun, přesun z rozdílů inventury). Vzhled sady: zaškrtávátko
 * v barvě textu (`CHOICE`), zvětšené na 20 px; řádek je dotykový cíl 44 px a písmo z `--mj-*`, takže
 * v terénu zůstane světlé a mimo terén následuje téma modulu.
 */
export function MovementNotifyCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] leading-5 text-[var(--mj-ink)]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className={cn(CHOICE, "h-5 w-5")}
      />
      Poslat notifikaci držiteli a účtárně (aplikace + e-mail)
    </label>
  );
}
