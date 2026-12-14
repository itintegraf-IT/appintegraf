"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert } from "../../_components/ui/Alert";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { Field } from "../../_components/ui/Field";
import { Select } from "../../_components/ui/Select";
import { MUTED_TEXT, SettingsPageHeader } from "../_components/SettingsShell";

/*
 * Vzhled (Task 15, artboard Nastaveni): vše v jedné kartě jako dřív; Přidat a Odebrat jako vedlejší akce,
 * jediná červená akce je Uložit.
 */

type UserOpt = { id: number; first_name: string; last_name: string; email?: string };

function personLabel(u: UserOpt) {
  return `${u.last_name} ${u.first_name}`.trim();
}

export default function NotificationsSettingsClient() {
  const [allUsers, setAllUsers] = useState<UserOpt[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [addUserId, setAddUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    try {
      const [usersRes, settingsRes] = await Promise.all([
        fetch("/api/equipment/users"),
        fetch("/api/equipment/settings/movement-notify"),
      ]);
      const usersData = await usersRes.json().catch(() => []);
      const settingsData = await settingsRes.json().catch(() => ({}));
      if (!usersRes.ok) {
        setErr(usersData.error ?? "Nepodařilo se načíst uživatele");
        return;
      }
      if (!settingsRes.ok) {
        setErr(settingsData.error ?? "Nepodařilo se načíst nastavení");
        return;
      }
      setAllUsers(Array.isArray(usersData) ? usersData : usersData.users ?? []);
      setSelectedIds(
        Array.isArray(settingsData.user_ids)
          ? settingsData.user_ids.map((id: unknown) => Number(id)).filter((n: number) => n > 0)
          : []
      );
    } catch {
      setErr("Načtení selhalo");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const selectedUsers = useMemo(() => {
    const byId = new Map(allUsers.map((u) => [u.id, u]));
    return selectedIds
      .map((id) => byId.get(id) ?? { id, first_name: "?", last_name: `ID ${id}` })
      .sort((a, b) => personLabel(a).localeCompare(personLabel(b), "cs"));
  }, [allUsers, selectedIds]);

  const availableToAdd = useMemo(
    () => allUsers.filter((u) => !selectedIds.includes(u.id)),
    [allUsers, selectedIds]
  );

  const addUser = () => {
    const id = parseInt(addUserId, 10);
    if (!Number.isFinite(id) || id <= 0 || selectedIds.includes(id)) return;
    setSelectedIds((prev) => [...prev, id]);
    setAddUserId("");
    setMsg("");
  };

  const removeUser = (id: number) => {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    setMsg("");
  };

  const save = async () => {
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/equipment/settings/movement-notify", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_ids: selectedIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error ?? "Uložení selhalo");
        return;
      }
      setSelectedIds(Array.isArray(data.user_ids) ? data.user_ids : selectedIds);
      setMsg("Uloženo.");
    } catch {
      setErr("Uložení selhalo");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SettingsPageHeader
        crumb="Notifikace pohybů"
        title="Notifikace pohybů"
        subtitle="Při přesunu a přiřazení se aplikace zeptá, zda poslat notifikaci držiteli a účtárně (oddělení Účetnictví). Zde přidáte další příjemce."
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />

      <Card>
        <p className={cn(MUTED_TEXT, "mb-4")}>
          Při přidělení, vrácení nebo přesunu majetku dostanou vybraní uživatelé in-app notifikaci a
          (pokud mají zapnuté e-maily pro majetek) i e-mail s odkazem na protokol.
        </p>

        {loading ? (
          <p className={MUTED_TEXT}>Načítám…</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end gap-2">
              <Field htmlFor="notify-add-user" label="Přidat uživatele" className="min-w-[220px] flex-1">
                <Select
                  id="notify-add-user"
                  value={addUserId}
                  onChange={setAddUserId}
                  allLabel="— Vyberte —"
                  options={availableToAdd.map((u) => ({ value: String(u.id), label: personLabel(u) }))}
                />
              </Field>
              <Button onClick={addUser} disabled={!addUserId}>
                <Plus className="h-4 w-4" aria-hidden />
                Přidat
              </Button>
            </div>

            {selectedUsers.length === 0 ? (
              <p className={MUTED_TEXT}>Zatím žádní dodateční příjemci.</p>
            ) : (
              <ul className="m-0 list-none divide-y divide-[color:var(--mj-line)] rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] p-0">
                {selectedUsers.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[14px] leading-5">
                    <span className="font-bold text-[var(--mj-ink)]">{personLabel(u)}</span>
                    <Button size="sm" variant="ghost" onClick={() => removeUser(u.id)} title="Odebrat">
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      Odebrat
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {err ? <Alert tone="danger">{err}</Alert> : null}
            {msg ? <Alert tone="success">{msg}</Alert> : null}

            <div>
              <Button variant="primary" onClick={() => void save()} disabled={saving}>
                {saving ? "Ukládám…" : "Uložit"}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
