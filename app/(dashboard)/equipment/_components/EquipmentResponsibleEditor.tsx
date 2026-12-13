"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Select } from "./ui/Select";

type UserOpt = { id: number; first_name: string; last_name: string };

function personLabel(u: { first_name: string; last_name: string } | null | undefined) {
  if (!u) return "";
  return `${u.last_name} ${u.first_name}`.trim();
}

const HEADING_TEXT = "Zodpovědná osoba (skupina)";

/**
 * Zodpovědná osoba skupiny majetku: jen čtení, nebo výběr (správce) s okamžitým uložením.
 *
 * Nadpis „Zodpovědná osoba (skupina)“ je skutečný nadpis (`h2`–`h4`), aby na sekci došla navigace
 * po nadpisech. U výběru je text nadpisu zároveň popiskem (`<label>` uvnitř nadpisu).
 * - `layout="card"` (detail položky, uvnitř `Card` bez titulku): nadpis jako titulek karty, výchozí `h2`.
 * - `layout="field"` (formuláře přidání a úpravy): nadpis ve vzhledu popisku pole, výchozí `h3`
 *   (sekce formuláře má `h2`); hodnota jen pro čtení v rámečku jako zamčené pole.
 */
export function EquipmentResponsibleEditor({
  categoryId,
  categoryName,
  currentUserId,
  currentPerson,
  canEdit,
  layout = "card",
  headingLevel,
}: {
  categoryId: number;
  categoryName: string;
  currentUserId: number | null;
  currentPerson: { first_name: string; last_name: string } | null;
  canEdit: boolean;
  layout?: "card" | "field";
  headingLevel?: 2 | 3 | 4;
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
  const Heading = `h${headingLevel ?? (layout === "card" ? 2 : 3)}` as const;
  const selectId = `responsible-${categoryId}`;
  const headingClass =
    layout === "card"
      ? "m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]"
      : "m-0 text-[13px] leading-[18px] font-bold text-[var(--mj-ink)]";
  // Ve formuláři vypadá nadpis jako popisek pole (Lato). Pravidlo tématu pro h1–h3 (Raleway) je mimo vrstvy
  // a přebije třídu Tailwindu, proto písmo přes inline styl.
  const headingStyle = layout === "field" ? { fontFamily: "var(--mj-font-body)" } : undefined;

  if (!canEdit) {
    return (
      <div className={cn("flex flex-col", layout === "card" ? "gap-2" : "gap-1.5")}>
        <Heading className={headingClass} style={headingStyle}>{HEADING_TEXT}</Heading>
        {layout === "card" ? (
          <p className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-ink)]">{shown}</p>
        ) : (
          <p className="m-0 box-border flex h-9 items-center rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] px-3 text-[15px] leading-[22px] text-[var(--mj-ink)]">
            {shown}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col", layout === "card" ? "gap-2" : "gap-1.5")}>
      <Heading className={headingClass} style={headingStyle}>
        <label htmlFor={selectId}>{HEADING_TEXT}</label>
      </Heading>
      <Select
        id={selectId}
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
