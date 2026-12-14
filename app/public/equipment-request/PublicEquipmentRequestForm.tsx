"use client";

import Link from "next/link";
import { useState } from "react";
import { PUBLIC_REQUEST_HONEYPOT_FIELD } from "@/lib/equipment/public-request-validation";
import { Select } from "@/app/(dashboard)/equipment/_components/ui/Select";
import { Field, Input, Textarea } from "@/app/(dashboard)/equipment/_components/ui/Field";
import { Button } from "@/app/(dashboard)/equipment/_components/ui/Button";
import { Alert } from "@/app/(dashboard)/equipment/_components/ui/Alert";

export function PublicEquipmentRequestForm({ showInternalLink = false }: { showInternalLink?: boolean }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState({
    requester_name: "",
    requester_email: "",
    requester_phone: "",
    department: "",
    position: "",
    equipment_type: "",
    description: "",
    priority: "st_edn_",
  });

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trap = new FormData(e.currentTarget).get(PUBLIC_REQUEST_HONEYPOT_FIELD);
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const res = await fetch("/api/public/equipment-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, [PUBLIC_REQUEST_HONEYPOT_FIELD]: typeof trap === "string" ? trap : "" }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Chyba při odesílání");
        setLoading(false);
        return;
      }

      setSuccess(data.message ?? "Požadavek úspěšně odeslán!");
      setForm({
        requester_name: "",
        requester_email: "",
        requester_phone: "",
        department: "",
        position: "",
        equipment_type: "",
        description: "",
        priority: "st_edn_",
      });
    } catch {
      setError("Chyba při odesílání");
    }
    setLoading(false);
  };

  return (
    <>
      {showInternalLink && (
        <Alert tone="info" className="mb-4">
          Jste přihlášeni. Pro předvyplněný formulář a přehled požadavků použijte{" "}
          <Link href="/pozadavky" className="font-bold underline">
            interní stránku IT požadavků
          </Link>
          .
        </Alert>
      )}

      {/* Formulář je zároveň karta (linka místo stínu); tokeny --mj-* následují tmavý režim IGIS (R21). */}
      <form
        onSubmit={handleSubmit}
        className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)]"
      >
        {/* Past na roboty: člověk pole nevidí ani nevyplní. */}
        <input
          type="text"
          name={PUBLIC_REQUEST_HONEYPOT_FIELD}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
          defaultValue=""
        />
        {error && (
          <Alert tone="danger" className="mb-4">
            {error}
          </Alert>
        )}
        {success && (
          <Alert tone="success" className="mb-4">
            {success}
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Jméno" htmlFor="public-request-name" required>
            <Input
              type="text"
              required
              maxLength={100}
              value={form.requester_name}
              onChange={(e) => setForm({ ...form, requester_name: e.target.value })}
            />
          </Field>
          <Field label="E-mail" htmlFor="public-request-email" required>
            <Input
              type="email"
              required
              maxLength={100}
              value={form.requester_email}
              onChange={(e) => setForm({ ...form, requester_email: e.target.value })}
            />
          </Field>
          <Field label="Telefon" htmlFor="public-request-phone">
            <Input
              type="tel"
              maxLength={20}
              value={form.requester_phone}
              onChange={(e) => setForm({ ...form, requester_phone: e.target.value })}
            />
          </Field>
          <Field label="Oddělení" htmlFor="public-request-department">
            <Input
              type="text"
              maxLength={100}
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            />
          </Field>
          <Field label="Pozice" htmlFor="public-request-position">
            <Input
              type="text"
              maxLength={100}
              value={form.position}
              onChange={(e) => setForm({ ...form, position: e.target.value })}
            />
          </Field>
          <Field label="Typ vybavení" htmlFor="public-request-equipment-type" required>
            <Input
              type="text"
              required
              maxLength={100}
              value={form.equipment_type}
              onChange={(e) => setForm({ ...form, equipment_type: e.target.value })}
              placeholder="např. notebook, monitor"
            />
          </Field>
          <Field label="Priorita" htmlFor="public-request-priority">
            <Select
              id="public-request-priority"
              value={form.priority}
              onChange={(value) => setForm({ ...form, priority: value })}
              options={[
                { value: "n_zk_", label: "Nízká" },
                { value: "st_edn_", label: "Střední" },
                { value: "vysok_", label: "Vysoká" },
              ]}
            />
          </Field>
          <Field label="Popis požadavku" htmlFor="public-request-description" required className="sm:col-span-2">
            <Textarea
              required
              maxLength={5000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
            />
          </Field>
        </div>

        <div className="mt-6">
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? "Odesílám…" : "Odeslat požadavek"}
          </Button>
        </div>
      </form>
    </>
  );
}
