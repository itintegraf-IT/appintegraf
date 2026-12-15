"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthHero } from "../_components/AuthHero";

export default function ImlEshopLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/public/iml-eshop/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Přihlášení se nezdařilo");
        return;
      }
      router.replace("/public/iml-eshop");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthHero title="Přihlášení">
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        <label className="block text-sm font-semibold">
          E-mail
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#E40101] focus:ring-1 focus:ring-[#E40101]"
          />
        </label>
        <label className="block text-sm font-semibold">
          Heslo
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#E40101] focus:ring-1 focus:ring-[#E40101]"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-md bg-[#E40101] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#c40101] disabled:opacity-60"
        >
          {busy ? "Přihlašuji…" : "Přihlásit"}
        </button>
        <p className="text-center text-xs text-gray-500">
          Heslo vám nastaví Integraf přes jednorázový odkaz. Self-service registrace
          není k dispozici.
        </p>
        <p className="text-center text-sm">
          <Link
            href="/public/iml-eshop/navod"
            className="font-semibold text-[#E40101] hover:underline"
          >
            Návod pro uživatele
          </Link>
        </p>
      </form>
    </AuthHero>
  );
}
