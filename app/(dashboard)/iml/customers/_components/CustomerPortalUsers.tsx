"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Copy,
  ExternalLink,
  KeyRound,
  Mail,
  Plus,
  Power,
  RefreshCw,
  Store,
  Trash2,
} from "lucide-react";

/** Shodné s lib/iml/portal-auth.ts (client-safe, bez server importů). */
const TTL_HOURS_DEFAULT = 48;
const TTL_HOURS_MIN = 1;
const TTL_HOURS_MAX = 720;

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

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback níže */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function CustomerPortalUsers({
  customerId,
  canWrite,
  canEshopAdmin = false,
}: {
  customerId: number;
  canWrite: boolean;
  canEshopAdmin?: boolean;
}) {
  const [users, setUsers] = useState<PortalUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [expiresHours, setExpiresHours] = useState(TTL_HOURS_DEFAULT);
  const [sendInviteEmail, setSendInviteEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [linkDialog, setLinkDialog] = useState<{
    userId: number;
    email: string;
    url: string;
    expires_at: string;
  } | null>(null);
  const [resetDialog, setResetDialog] = useState<PortalUser | null>(null);
  const [resetHours, setResetHours] = useState(TTL_HOURS_DEFAULT);
  const [deleteDialog, setDeleteDialog] = useState<PortalUser | null>(null);
  const [copied, setCopied] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [emailSentMsg, setEmailSentMsg] = useState<string | null>(null);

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
    setEmailSentMsg(null);
    try {
      const res = await fetch(`/api/iml/customers/${customerId}/portal-users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name,
          expires_hours: expiresHours,
          send_email: sendInviteEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Vytvoření selhalo");
        return;
      }
      setEmail("");
      setName("");
      setLinkDialog({
        userId: data.user.id,
        email: data.user.email,
        url: data.set_password_url,
        expires_at: data.expires_at,
      });
      if (data.emailed === true) {
        setEmailSentMsg(`Pozvánka odeslána na ${data.user.email}`);
      } else if (data.emailed === false) {
        setEmailSentMsg(data.email_error || "E-mail se nepodařilo odeslat — odkaz můžete zkopírovat.");
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function confirmReset() {
    if (!canWrite || !resetDialog) return;
    setBusy(true);
    setError(null);
    setEmailSentMsg(null);
    try {
      const res = await fetch(
        `/api/iml/customers/${customerId}/portal-users/${resetDialog.id}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expires_hours: resetHours }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Reset selhal");
        return;
      }
      setResetDialog(null);
      setLinkDialog({
        userId: resetDialog.id,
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

  async function confirmDelete() {
    if (!canWrite || !deleteDialog) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/iml/customers/${customerId}/portal-users/${deleteDialog.id}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Smazání selhalo");
        return;
      }
      setDeleteDialog(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!linkDialog) return;
    const ok = await copyTextToClipboard(linkDialog.url);
    if (ok) {
      setCopied(true);
      setError(null);
      setTimeout(() => setCopied(false), 1500);
    } else {
      setError("Kopírování selhalo — vyberte odkaz v poli a zkopírujte ručně (Ctrl+C).");
    }
  }

  async function openEshopPreview() {
    if (!canEshopAdmin || previewBusy) return;
    setPreviewBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/iml/eshop/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Náhled e-shopu se nepodařilo otevřít");
        return;
      }
      window.open("/public/iml-eshop", "_blank", "noopener,noreferrer");
    } finally {
      setPreviewBusy(false);
    }
  }

  async function sendInviteFromDialog() {
    if (!canWrite || !linkDialog) return;
    setEmailSending(true);
    setEmailSentMsg(null);
    setError(null);
    try {
      const res = await fetch(
        `/api/iml/customers/${customerId}/portal-users/${linkDialog.userId}/send-invite`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            set_password_url: linkDialog.url,
            expires_at: linkDialog.expires_at,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Odeslání e-mailu selhalo");
        return;
      }
      setEmailSentMsg(`Pozvánka odeslána na ${linkDialog.email}`);
    } finally {
      setEmailSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-sm text-gray-600">
          Účty pro zákaznický portál{" "}
          <code className="rounded bg-gray-100 px-1 text-xs">/public/iml-eshop</code>.
          Zákazník nemá přístup do intranetu — jen ke katalogu a objednávkám této
          jednotky.
        </p>
        {canEshopAdmin ? (
          <button
            type="button"
            disabled={previewBusy}
            onClick={() => void openEshopPreview()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-[#303d48] hover:bg-gray-50 disabled:opacity-50"
          >
            <Store className="h-4 w-4" />
            {previewBusy ? "Otevírám…" : "Otevřít e-shop"}
            <ExternalLink className="h-3.5 w-3.5 opacity-60" />
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {canWrite ? (
        <form
          onSubmit={createUser}
          className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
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
            <label className="w-full text-xs font-medium text-gray-600 sm:w-28">
              Platnost (h)
              <input
                type="number"
                min={TTL_HOURS_MIN}
                max={TTL_HOURS_MAX}
                value={expiresHours}
                onChange={(e) => setExpiresHours(Number(e.target.value) || TTL_HOURS_DEFAULT)}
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
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={sendInviteEmail}
              onChange={(e) => setSendInviteEmail(e.target.checked)}
              className="rounded border-gray-300"
            />
            Odeslat pozvánku e-mailem
          </label>
          <p className="text-xs text-gray-500">
            Platnost odkazu {TTL_HOURS_MIN}–{TTL_HOURS_MAX} h
            (výchozí {TTL_HOURS_DEFAULT} h).
          </p>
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
                          onClick={() => {
                            setResetHours(TTL_HOURS_DEFAULT);
                            setResetDialog(u);
                          }}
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
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteDialog(u)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                          title="Smazat účet"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Smazat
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

      {deleteDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Smazat e-shop účet</h3>
            <p className="mt-1 text-sm text-gray-600">
              Účet <strong>{deleteDialog.email}</strong> se trvale smaže. Objednávky
              zůstanou. E-mail bude možné použít znovu pro nový účet.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialog(null)}
                className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50"
              >
                Zrušit
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmDelete()}
                className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                Smazat
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {resetDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Reset hesla</h3>
            <p className="mt-1 text-sm text-gray-600">
              Nový odkaz pro {resetDialog.email}. Stávající odkazy přestanou platit.
            </p>
            <label className="mt-3 block text-xs font-medium text-gray-600">
              Platnost odkazu (hodiny)
              <input
                type="number"
                min={TTL_HOURS_MIN}
                max={TTL_HOURS_MAX}
                value={resetHours}
                onChange={(e) =>
                  setResetHours(Number(e.target.value) || TTL_HOURS_DEFAULT)
                }
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetDialog(null)}
                className="rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50"
              >
                Zrušit
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmReset()}
                className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                Vygenerovat odkaz
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {linkDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Odkaz pro nastavení hesla</h3>
            <p className="mt-1 text-sm text-gray-600">
              Předávejte zákazníkovi ({linkDialog.email}). Platnost do{" "}
              {new Date(linkDialog.expires_at).toLocaleString("cs-CZ")}.
            </p>
            {emailSentMsg ? (
              <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">
                {emailSentMsg}
              </p>
            ) : null}
            <textarea
              readOnly
              value={linkDialog.url}
              className="mt-3 w-full rounded-md border border-gray-300 bg-gray-50 px-3 py-2 text-xs"
              rows={3}
              onFocus={(e) => e.target.select()}
            />
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={emailSending || busy}
                onClick={() => void sendInviteFromDialog()}
                className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-60"
              >
                <Mail className="h-4 w-4" />
                {emailSending ? "Odesílám…" : "Odeslat e-mail"}
              </button>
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
                onClick={() => {
                  setLinkDialog(null);
                  setEmailSentMsg(null);
                  setCopied(false);
                }}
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
