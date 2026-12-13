"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DIALOG_TOUCH } from "../_components/EquipmentDialog";
import { Alert } from "../_components/ui/Alert";
import { Button } from "../_components/ui/Button";
import { DateInput } from "../_components/ui/DateInput";
import { Field as FormField, Input, Textarea } from "../_components/ui/Field";
import { Select } from "../_components/ui/Select";
import { postCampaignApi } from "./campaign-api";

export type ManagerOption = { id: number; label: string };

type Field = "name" | "asOfDate" | "managerUserId" | "notes";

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
    <section
      aria-labelledby="campaign-create-heading"
      className="flex flex-col gap-4 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6"
    >
      <h2
        id="campaign-create-heading"
        className="m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]"
      >
        Nová inventarizace
      </h2>
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {/* Field sady: chyba ze serveru pod polem (id campaign-name-error), aria-invalid a aria-describedby jako dřív. */}
        <FormField label="Název" htmlFor="campaign-name" error={fieldErrors.name}>
          <Input
            id="campaign-name"
            className="max-sm:h-11"
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </FormField>
        {/* Field sady: chyba ze serveru se ukáže jednou (DateInput pak vlastní hlášku nekreslí). */}
        <FormField label="K datu" htmlFor="campaign-date" error={fieldErrors.asOfDate}>
          <DateInput value={asOfDate} onChange={setAsOfDate} />
        </FormField>
        <FormField
          className="md:col-span-2"
          label="Osoba odpovědná za provedení inventarizace"
          htmlFor="campaign-manager"
          hint="Dostává upozornění na odevzdané inventury a podepisuje soupis."
          error={fieldErrors.managerUserId}
        >
          <Select
            id="campaign-manager"
            value={managerUserId}
            onChange={setManagerUserId}
            invalid={Boolean(fieldErrors.managerUserId)}
            allLabel="— Vyberte osobu —"
            options={users.map((u) => ({ value: String(u.id), label: u.label }))}
          />
        </FormField>
        <FormField
          className="md:col-span-2"
          label={
            <>
              Poznámka <span className="font-normal text-[var(--mj-ink-muted)]">(nepovinná)</span>
            </>
          }
          htmlFor="campaign-notes"
          error={fieldErrors.notes}
        >
          <Textarea
            id="campaign-notes"
            rows={2}
            maxLength={5000}
            className="min-h-0"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </FormField>
        <div className="flex flex-col items-start gap-2 md:col-span-2">
          {/* Stará chyba ze serveru se smaže už při kliknutí, před nativní kontrolou formuláře, aby nezakryla
              hlášku DateInput o neplatném ručním zápisu (Enter v poli odešle formulář také přes toto tlačítko). */}
          <Button
            type="submit"
            variant="primary"
            className={DIALOG_TOUCH}
            disabled={busy}
            onClick={() => setFieldErrors({})}
          >
            {busy ? "Zakládám…" : "Založit inventarizaci"}
          </Button>
          <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
            Založení nic nespouští — inventury skupin vzniknou až tlačítkem Spustit na detailu.
          </p>
          {error ? <Alert tone="danger" className="self-stretch">{error}</Alert> : null}
        </div>
      </form>
    </section>
  );
}
