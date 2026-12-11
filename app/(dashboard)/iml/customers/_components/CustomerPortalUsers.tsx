"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Plus, Power, RefreshCw } from "lucide-react";

type PortalUser = {
  id: number;
  email: string;
  name: string | null;
  is_active: boolean;
  password_set_at: string | null;
  last_login_at: string | null;
  status: "active" | "inactive" | "pending_password";
};

function statusLabel(status: PortalUser["status"]) {
  if (status === "active") return "Aktivní";
  if (status === "inactive") return "Neaktivní";
  return "Čeká na heslo";
}

export default function CustomerPortalUsers({
  customerId,
  canWrite,
}: {
  customerId: number;
  canWrite: boolean;
}) {
  const [users, setUsers] = useState<PortalUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkDialog, setLinkDialog] = useState<{
    email: string;
    url: string;
    expires_at: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/iml/customers/${customerId}/portal-users`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Nepodařilo se načíst účty");
      setUsers([]);
    } else {
      setUsers(data.users || []);
    }
    setLoading(false);
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createUser(e: FormEvent) {
    e.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/iml/customers/${customerId}/portal-users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Vytvoření selhalo");
        return;
      }
      setEmail("");
      setName("");
      setLinkDialog({
        email: data.user.email,
        url: data.set_password_url,
        expires_at: data.expires_at,
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(userId: number) {
    if (!canWrite) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/iml/customers/${customerId}/portal-users/${userId}/reset-password`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Reset selhal");
        return;
      }
      setLinkDialog({
        email: data.email,
        url: data.set_password_url,
        expires_at: data.expires_at,
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(user: PortalUser) {
    if (!canWrite) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/iml/customers/${customerId}/portal-users/${user.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: !user.is_active }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Změna stavu selhala");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!linkDialog) return;
    await navigator.clipboard.writeText(linkDialog.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Účty pro zákaznický portál{" "}
        <code className="rounded bg-gray-100 px-1 text-xs">/public/iml-eshop</code>.
        Zákazník nemá přístup do intranetu — jen ke katalogu a objednávkám této jednotky.
      </p>

      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {canWrite ? (
        <form
          onSubmit={createUser}
          className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:flex-row sm:items-end"
        >
          <label className="flex-1 text-xs font-medium text-gray-600">
            E-mail
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="flex-1 text-xs font-medium text-gray-600">
            Jméno
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Přidat účet
          </button>
        </form>
      ) : null}

      {loading ? (
        <p className="text-sm text-gray-500">Načítám…</p>
      ) : users.length === 0 ? (
        <p className="text-sm text-gray-500">Zatím žádné e-shop účty.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2">E-mail</th>
                <th className="px-3 py-2">Jméno</th>
                <th className="px-3 py-2">Stav</th>
                <th className="px-3 py-2">Poslední login</th>
                {canWrite ? <th className="px-3 py-2">Akce</th> : null}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-gray-100">
                  <td className="px-3 py-2 font-medium">{u.email}</td>
                  <td className="px-3 py-2">{u.name || "—"}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        u.status === "active"
                          ? "bg-green-50 text-green-700"
                          : u.status === "pending_password"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {statusLabel(u.status)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-gray-600">
                    {u.last_login_at
                      ? new Date(u.last_login_at).toLocaleString("cs-CZ")
                      : "—"}
                  </td>
                  {canWrite ? (
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          disabled={busy || !u.is_active}
                          onClick={() => void resetPassword(u.id)}
                          className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-50"
                          title="Reset hesla"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Reset
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void toggleActive(u)}
                          className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50"
                          title={u.is_active ? "Deaktivovat" : "Aktivovat"}
                        >
                          <Power className="h-3.5 w-3.5" />
                          {u.is_active ? "Deaktivovat" : "Aktivovat"}
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <button
        type="button"
        onClick={() => void load()}
        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Obnovit
      </button>

      {linkDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Odkaz pro nastavení hesla</h3>
            <p className="mt-1 text-sm text-gray-600">
              Předávejte zákazníkovi ({linkDialog.email}). Platnost do{" "}
              {new Date(linkDialog.expires_at).toLocaleString("cs-CZ")}.
            </p>
            <textarea
              readOnly
              value={linkDialog.url}
              className="mt-3 w-full rounded-md border border-gray-300 bg-gray-50 px-3 py-2 text-xs"
              rows={3}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50"
              >
                <Copy className="h-4 w-4" />
                {copied ? "Zkopírováno" : "Kopírovat"}
              </button>
              <button
                type="button"
                onClick={() => setLinkDialog(null)}
                className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Zavřít
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
