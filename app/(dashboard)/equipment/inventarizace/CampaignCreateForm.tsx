"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { DateInput } from "../_components/ui/DateInput";
import { Field as FormField } from "../_components/ui/Field";
import { Select } from "../_components/ui/Select";
import { primaryButton } from "../inventura/[id]/FieldUi";
import { postCampaignApi } from "./campaign-api";

export type ManagerOption = { id: number; label: string };

type Field = "name" | "asOfDate" | "managerUserId" | "notes";

const inputClass = "min-h-11 w-full rounded-lg border border-border bg-background px-3";
const errorClass = "mt-1 flex items-start gap-1.5 text-sm font-medium text-primary dark:text-destructive";

function FieldError({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className={errorClass}>
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** Založení inventarizace (ve stavu Připravená — inventury skupin vzniknou až spuštěním). */
export function CampaignCreateForm({
  users,
  currentUserId,
  defaultName,
  defaultAsOfDate,
}: {
  users: ManagerOption[];
  currentUserId: number;
  defaultName: string;
  defaultAsOfDate: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [asOfDate, setAsOfDate] = useState(defaultAsOfDate);
  const [managerUserId, setManagerUserId] = useState(
    users.some((u) => u.id === currentUserId) ? String(currentUserId) : ""
  );
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setFieldErrors({});
    const result = await postCampaignApi<{ id: number }>(
      "/api/equipment/inventory-campaigns",
      { name, asOfDate, managerUserId: managerUserId ? Number(managerUserId) : null, notes: notes || null },
      "Inventarizaci se nepodařilo založit."
    );
    if (result.ok) {
      router.push(`/equipment/inventarizace/${result.data.id}`);
      return;
    }
    setBusy(false);
    const field = result.field as Field | undefined;
    if (field && ["name", "asOfDate", "managerUserId", "notes"].includes(field)) {
      setFieldErrors({ [field]: result.error });
    } else {
      setError(result.error);
    }
  };

  return (
    <section aria-labelledby="campaign-create-heading" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 id="campaign-create-heading" className="text-lg font-semibold">
        Nová inventarizace
      </h2>
      <form
        className="grid gap-3 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <label htmlFor="campaign-name" className="mb-1 block text-sm font-medium">
            Název
          </label>
          <input
            id="campaign-name"
            className={inputClass}
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? "campaign-name-error" : undefined}
          />
          <FieldError id="campaign-name-error" text={fieldErrors.name} />
        </div>
        {/* Field sady: chyba ze serveru se ukáže jednou (DateInput pak vlastní hlášku nekreslí). */}
        <FormField label="K datu" htmlFor="campaign-date" error={fieldErrors.asOfDate}>
          <DateInput value={asOfDate} onChange={setAsOfDate} />
        </FormField>
        <div className="md:col-span-2">
          <label htmlFor="campaign-manager" className="mb-1 block text-sm font-medium">
            Osoba odpovědná za provedení inventarizace
          </label>
          <Select
            id="campaign-manager"
            value={managerUserId}
            onChange={setManagerUserId}
            invalid={Boolean(fieldErrors.managerUserId)}
            aria-describedby={fieldErrors.managerUserId ? "campaign-manager-error" : "campaign-manager-hint"}
            allLabel="— Vyberte osobu —"
            options={users.map((u) => ({ value: String(u.id), label: u.label }))}
          />
          <p id="campaign-manager-hint" className="mt-1 text-xs text-muted-foreground">
            Dostává upozornění na odevzdané inventury a podepisuje soupis.
          </p>
          <FieldError id="campaign-manager-error" text={fieldErrors.managerUserId} />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="campaign-notes" className="mb-1 block text-sm font-medium">
            Poznámka <span className="font-normal text-muted-foreground">(nepovinná)</span>
          </label>
          <textarea
            id="campaign-notes"
            rows={2}
            maxLength={5000}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <FieldError id="campaign-notes-error" text={fieldErrors.notes} />
        </div>
        <div className="space-y-2 md:col-span-2">
          {/* Stará chyba ze serveru se smaže už při kliknutí, před nativní kontrolou formuláře, aby nezakryla
              hlášku DateInput o neplatném ručním zápisu (Enter v poli odešle formulář také přes toto tlačítko). */}
          <button type="submit" disabled={busy} className={primaryButton} onClick={() => setFieldErrors({})}>
            {busy ? "Zakládám…" : "Založit inventarizaci"}
          </button>
          <p className="text-xs text-muted-foreground">
            Založení nic nespouští — inventury skupin vzniknou až tlačítkem Spustit na detailu.
          </p>
          {error ? (
            <p role="alert" className={errorClass}>
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {error}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
