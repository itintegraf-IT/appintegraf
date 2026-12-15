"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthHero } from "../_components/AuthHero";

function SetPasswordForm() {
  const router = useRouter();
  const search = useSearchParams();
  const token = search.get("token")?.trim() ?? "";
  const [emailMasked, setEmailMasked] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("Chybí odkaz pro nastavení hesla");
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch(
        `/api/public/iml-eshop/auth/set-password?token=${encodeURIComponent(token)}`
      );
      const data = await res.json().catch(() => ({}));
      if (cancelled) return;
      if (!res.ok) {
        setError(data.error || "Odkaz je neplatný");
        return;
      }
      setEmailMasked(data.email_masked ?? null);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== password2) {
      setError("Hesla se neshodují");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/public/iml-eshop/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Nepodařilo se nastavit heslo");
        return;
      }
      router.replace("/public/iml-eshop");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthHero title="Nastavení hesla">
      {!ready ? (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">{error || "Ověřuji odkaz…"}</p>
          <p className="text-center text-sm">
            <Link
              href="/public/iml-eshop/navod"
              className="font-semibold text-[#E40101] hover:underline"
            >
              Návod pro uživatele
            </Link>
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {emailMasked ? (
            <p className="text-sm text-gray-600">
              Účet: <span className="font-semibold text-[#303d48]">{emailMasked}</span>
            </p>
          ) : null}
          {error ? (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          ) : null}
          <label className="block text-sm font-semibold">
            Nové heslo
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#E40101] focus:ring-1 focus:ring-[#E40101]"
            />
          </label>
          <label className="block text-sm font-semibold">
            Potvrzení hesla
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#E40101] focus:ring-1 focus:ring-[#E40101]"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-[#E40101] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#c40101] disabled:opacity-60"
          >
            {busy ? "Ukládám…" : "Uložit heslo a pokračovat"}
          </button>
          <p className="text-center text-sm">
            <Link
              href="/public/iml-eshop/navod"
              className="font-semibold text-[#E40101] hover:underline"
            >
              Návod pro uživatele
            </Link>
          </p>
        </form>
      )}
    </AuthHero>
  );
}

export default function ImlEshopSetPasswordPage() {
  return (
    <Suspense fallback={<AuthHero title="Nastavení hesla"><p className="text-sm">Načítám…</p></AuthHero>}>
      <SetPasswordForm />
    </Suspense>
  );
}
