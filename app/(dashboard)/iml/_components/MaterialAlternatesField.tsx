"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { MaterialCategoryCode } from "@/lib/materialy/categories";

type Option = {
  id: number;
  label: string;
};

type Props = {
  category: Extract<MaterialCategoryCode, "PAPER" | "FOIL">;
  /** Primární materiál (string ID) — nesmí být v náhradách. */
  primaryId: string;
  value: string[];
  onChange: (ids: string[]) => void;
};

export function MaterialAlternatesField({
  category,
  primaryId,
  value,
  onChange,
}: Props) {
  const [options, setOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/materialy/options?category=${category}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setOptions(data.options ?? []);
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category]);

  // Primární zmizí z náhrad automaticky.
  useEffect(() => {
    if (!primaryId) return;
    if (!value.includes(primaryId)) return;
    onChange(value.filter((id) => id !== primaryId));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- jen při změně primary
  }, [primaryId]);

  const used = useMemo(() => new Set(value.filter(Boolean)), [value]);

  function availableForRow(currentId: string): Option[] {
    return options.filter((o) => {
      const sid = String(o.id);
      if (primaryId && sid === primaryId) return false;
      if (sid === currentId) return true;
      return !used.has(sid);
    });
  }

  function updateAt(index: number, nextId: string) {
    const next = [...value];
    next[index] = nextId;
    onChange(next.filter(Boolean));
  }

  function removeAt(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  function addRow() {
    const first = options.find((o) => {
      const sid = String(o.id);
      if (primaryId && sid === primaryId) return false;
      return !used.has(sid);
    });
    if (!first) return;
    onChange([...value, String(first.id)]);
  }

  const canAdd =
    !loading &&
    options.some((o) => {
      const sid = String(o.id);
      if (primaryId && sid === primaryId) return false;
      return !used.has(sid);
    });

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-dashed border-gray-200 bg-gray-50/80 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Náhrady
        </p>
        <button
          type="button"
          onClick={addRow}
          disabled={!canAdd}
          className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Přidat náhradu
        </button>
      </div>
      {value.length === 0 ? (
        <p className="text-xs text-gray-500">
          Volitelné alternativní materiály stejné kategorie.
        </p>
      ) : (
        <ul className="space-y-2">
          {value.map((id, index) => (
            <li key={`${id}-${index}`} className="flex items-center gap-2">
              <select
                value={id}
                disabled={loading}
                onChange={(e) => updateAt(index, e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                {availableForRow(id).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeAt(index)}
                className="rounded-md p-2 text-gray-500 hover:bg-red-50 hover:text-red-600"
                title="Odebrat náhradu"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
