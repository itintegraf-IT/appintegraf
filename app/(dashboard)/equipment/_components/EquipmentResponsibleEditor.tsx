"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Label } from "./ui/Field";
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
        <p className="m-0 text-[13px] leading-[18px] font-bold text-[var(--mj-ink-muted)]">Zodpovědná osoba (skupina)</p>
        <p className="m-0 mt-1 text-[14px] leading-5 font-bold text-[var(--mj-ink)]">{shown}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`responsible-${categoryId}`}>Zodpovědná osoba (skupina)</Label>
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
      <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
        Platí pro celou skupinu {categoryName} (není to totéž co držitel položky).
        Odebrání = prázdná volba.
      </p>
      {error ? <p className="m-0 text-[12px] leading-4 text-[var(--mj-danger)]">{error}</p> : null}
    </div>
  );
}
