"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, Plus, Trash2 } from "lucide-react";

type UserOpt = {
  id: number;
  first_name: string;
  last_name: string;
  email?: string | null;
};

function personLabel(u: UserOpt) {
  return `${u.last_name} ${u.first_name}`.trim() || `ID ${u.id}`;
}

export function ImlEshopNotifySettingsTab({ canAdmin }: { canAdmin: boolean }) {
  const [candidates, setCandidates] = useState<UserOpt[]>([]);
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
      const res = await fetch("/api/iml/settings/eshop-order-notify");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error ?? "Nepodařilo se načíst nastavení");
        return;
      }
      const fromApi = [
        ...(Array.isArray(data.candidates) ? data.candidates : []),
        ...(Array.isArray(data.users) ? data.users : []),
      ] as UserOpt[];
      const byId = new Map<number, UserOpt>();
      for (const u of fromApi) {
        if (u?.id) byId.set(u.id, u);
      }
      setCandidates([...byId.values()]);
      setSelectedIds(
        Array.isArray(data.user_ids)
          ? data.user_ids.map((id: unknown) => Number(id)).filter((n: number) => n > 0)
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
    const byId = new Map(candidates.map((u) => [u.id, u]));
    return selectedIds
      .map((id) => byId.get(id) ?? { id, first_name: "?", last_name: `ID ${id}` })
      .sort((a, b) => personLabel(a).localeCompare(personLabel(b), "cs"));
  }, [candidates, selectedIds]);

  const availableToAdd = useMemo(
    () => candidates.filter((u) => !selectedIds.includes(u.id)),
    [candidates, selectedIds]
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
    if (!canAdmin) return;
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/iml/settings/eshop-order-notify", {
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
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-2">
        <Bell className="mt-0.5 h-5 w-5 text-red-600" />
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            Notifikace objednávek z e-shopu
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Vybraní uživatelé dostanou při nové objednávce z zákaznického portálu
            upozornění v aplikaci a e-mail (pokud je SMTP zapnuté) s odkazem na
            objednávku.
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Načítám…</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[220px] flex-1 text-sm text-gray-700">
              <span className="mb-1 block font-medium">Přidat uživatele</span>
              <select
                value={addUserId}
                onChange={(e) => setAddUserId(e.target.value)}
                disabled={!canAdmin}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="">— Vyberte —</option>
                {availableToAdd.map((u) => (
                  <option key={u.id} value={u.id}>
                    {personLabel(u)}
                    {u.email ? ` (${u.email})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={addUser}
              disabled={!canAdmin || !addUserId}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Přidat
            </button>
          </div>

          {selectedUsers.length === 0 ? (
            <p className="text-sm text-gray-500">
              Zatím žádní příjemci — bez výběru se notifikace neodesílají.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {selectedUsers.map((u) => (
                <li
                  key={u.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span className="font-medium text-gray-900">
                    {personLabel(u)}
                    {u.email ? (
                      <span className="ml-2 font-normal text-gray-500">{u.email}</span>
                    ) : null}
                  </span>
                  {canAdmin ? (
                    <button
                      type="button"
                      onClick={() => removeUser(u.id)}
                      className="inline-flex items-center gap-1 rounded border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
                      title="Odebrat"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Odebrat
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {err ? <p className="text-sm text-red-600">{err}</p> : null}
          {msg ? <p className="text-sm text-green-700">{msg}</p> : null}

          {canAdmin ? (
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {saving ? "Ukládám…" : "Uložit"}
            </button>
          ) : (
            <p className="text-xs text-gray-500">
              Úpravu mohou uložit jen uživatelé s IML Admin.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
