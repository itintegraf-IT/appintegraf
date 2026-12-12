"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Select } from "./ui/Select";

type UserOpt = { id: number; first_name: string; last_name: string };

function personLabel(u: { first_name: string; last_name: string } | null | undefined) {
  if (!u) return "";
  return `${u.last_name} ${u.first_name}`.trim();
}

export function EquipmentResponsibleEditor({
  categoryId,
  categoryName,
  currentUserId,
  currentPerson,
  canEdit,
}: {
  categoryId: number;
  categoryName: string;
  currentUserId: number | null;
  currentPerson: { first_name: string; last_name: string } | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [users, setUsers] = useState<UserOpt[]>([]);
  /** Do načtení uživatelů je výběr neaktivní: aktuální osoba by nebyla mezi volbami a klik by poslal odebrání. */
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [value, setValue] = useState(currentUserId != null ? String(currentUserId) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setValue(currentUserId != null ? String(currentUserId) : "");
  }, [currentUserId]);

  useEffect(() => {
    if (!canEdit) return;
    fetch("/api/equipment/users")
      .then((r) => r.json())
      .then((d) => {
        setUsers(Array.isArray(d) ? d : []);
        setUsersLoaded(true);
      })
      .catch(() => undefined);
  }, [canEdit]);

  const save = async (next: string) => {
    setError("");
    setValue(next);
    setSaving(true);
    try {
      const res = await fetch(`/api/equipment/categories/${categoryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responsible_user_id: next === "" ? null : parseInt(next, 10) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Uložení se nezdařilo");
        return;
      }
      router.refresh();
    } catch {
      setError("Uložení se nezdařilo");
    } finally {
      setSaving(false);
    }
  };

  const shown = personLabel(currentPerson) || "— Bez zodpovědné osoby";

  if (!canEdit) {
    return (
      <div>
        <p className="text-sm text-gray-500">Zodpovědná osoba (skupina)</p>
        <p className="font-medium">{shown}</p>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={`responsible-${categoryId}`} className="mb-1 block text-sm font-medium text-gray-700">
        Zodpovědná osoba (skupina)
      </label>
      <Select
        id={`responsible-${categoryId}`}
        value={value}
        disabled={saving || !usersLoaded}
        onChange={(next) => void save(next)}
        allLabel="— Bez zodpovědné osoby —"
        options={[
          // Aktuální osoba mimo načtený seznam (např. neaktivní účet) zůstane vidět jako vybraná. Jinak by
          // spouštěč ukázal „— Bez zodpovědné osoby —“ a jeho výběr by osobu odebral (nativní select by
          // v tu chvíli změnu nehlásil).
          ...(value && !users.some((u) => String(u.id) === value)
            ? [{ value, label: personLabel(currentPerson) || `#${value}` }]
            : []),
          ...users.map((u) => ({ value: String(u.id), label: personLabel(u) })),
        ]}
      />
      <p className="mt-1 text-xs text-gray-500">
        Platí pro celou skupinu {categoryName} (není to totéž co držitel položky).
        Odebrání = prázdná volba.
      </p>
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
