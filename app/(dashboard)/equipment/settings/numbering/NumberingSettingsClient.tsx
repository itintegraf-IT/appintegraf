"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import { Alert } from "../../_components/ui/Alert";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { Field, Input } from "../../_components/ui/Field";
import { KeyValue } from "../../_components/ui/KeyValue";
import { readApiResponse } from "@/lib/equipment/api-response";
import { cn } from "@/lib/utils";
import { INLINE_ERROR, MONO, SettingsPageHeader } from "../_components/SettingsShell";

type Props = {
  start: number | null;
  lastIssued: number | null;
  maxInDb: number | null;
  minAllowed: number;
  nextTag: string | null;
};

/*
 * Vzhled (Task 15, artboard Nastaveni): karta Stav řady (KeyValue) a karta formuláře; jediná červená akce je
 * Nastavit řadu… / Změnit start řady…. Chyba zadání zůstává jako dřív bez role (ohlásí se až chyba uložení).
 */

export function NumberingSettingsClient({ start, lastIssued, maxInDb, minAllowed, nextTag }: Props) {
  const router = useRouter();
  // Ptáme se na nejvyšší použité inventární číslo drobného majetku (i z dřívější evidence) — +1 dopočítá
  // aplikace (žádné počítání z hlavy).
  const [lastGen, setLastGen] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedStart, setSavedStart] = useState<number | null>(null);

  const trimmed = lastGen.trim();
  const lastGenNumber = /^1\d{5}$/.test(trimmed) ? Number(trimmed) : null;
  const newStart = lastGenNumber !== null ? lastGenNumber + 1 : null;
  const inputError =
    trimmed === ""
      ? null
      : lastGenNumber === null
        ? "Zadejte šestimístné číslo řady drobného majetku (např. 100875)."
        : newStart! < minAllowed
          ? `Aplikace už použila čísla do ${minAllowed - 1} — start řady musí být aspoň ${minAllowed}.`
          : null;
  const canSubmit = newStart !== null && inputError === null && !saving;

  const save = async () => {
    if (newStart === null) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/equipment/settings/asset-numbering", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start: newStart }),
      });
      const result = await readApiResponse<{ ok: true; start: number }>(res, "Nastavení se nepodařilo uložit.");
      setConfirmOpen(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSavedStart(result.data.start);
      setLastGen("");
      router.refresh();
    } catch {
      setConfirmOpen(false);
      setError("Spojení se serverem selhalo. Nastavení se možná neuložilo — obnovte stránku a zkontrolujte ho.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SettingsPageHeader
        crumb="Inventární čísla"
        title="Inventární čísla"
        subtitle="Číselná řada drobného majetku. Navazuje na řadu 100xxx z účetnictví."
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />

      <Card title="Stav řady">
        <KeyValue
          rows={[
            { label: "Start řady", value: <span className={MONO}>{start ?? "nenastaven"}</span> },
            { label: "Nejvyšší číslo řady v aplikaci", value: <span className={MONO}>{maxInDb ?? "—"}</span> },
            { label: "Poslední vydané aplikací", value: <span className={MONO}>{lastIssued ?? "—"}</span> },
            { label: "Další přidělené číslo", value: <span className={cn(MONO, "font-bold")}>{nextTag ?? "—"}</span> },
          ]}
        />

        {start == null ? (
          <Alert tone="warning" role="status" className="mt-4">
            Řada zatím není nastavená. Dokud ji nenastavíte, nový majetek s automatickým číslem nejde uložit.
          </Alert>
        ) : null}
      </Card>

      <Card title={start == null ? "Nastavit řadu" : "Změnit start řady"}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) setConfirmOpen(true);
          }}
          className="flex flex-col gap-4"
        >
          <Field
            htmlFor="series-last"
            label="Nejvyšší použité inventární číslo drobného majetku (i z dřívější evidence)"
            hint="Opište nejvyšší číslo řady 100xxx, které už bylo použité — i v dřívější účetní evidenci. Aplikace pak čísluje od dalšího čísla postupně a žádné číslo nepoužije dvakrát."
            className="max-w-[420px]"
          >
            <Input
              type="text"
              inputMode="numeric"
              value={lastGen}
              onChange={(e) => {
                setLastGen(e.target.value);
                setSavedStart(null);
              }}
              placeholder="např. 100875"
              invalid={Boolean(inputError)}
              className="w-48 font-mono tabular-nums"
            />
          </Field>
          {inputError ? (
            <p className={INLINE_ERROR}>
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {inputError}
            </p>
          ) : newStart !== null ? (
            <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
              První číslo, které přidělí aplikace:{" "}
              <span className={cn(MONO, "font-bold text-[var(--mj-ink)]")}>{newStart}</span>
            </p>
          ) : null}
          <div>
            <Button type="submit" variant="primary" disabled={!canSubmit}>
              {start == null ? "Nastavit řadu…" : "Změnit start řady…"}
            </Button>
          </div>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {savedStart !== null ? (
            <Alert tone="success">Uloženo. Aplikace přidělí jako další číslo nejméně {savedStart}.</Alert>
          ) : null}
        </form>
      </Card>

      <EquipmentDialog
        open={confirmOpen}
        title={`Nastavit start řady na ${newStart ?? ""}?`}
        confirmLabel="Nastavit řadu"
        busy={saving}
        onConfirm={() => void save()}
        onCancel={() => setConfirmOpen(false)}
      >
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[14px] leading-5">
          <dt className="text-[var(--mj-ink-muted)]">Nejvyšší použité inventární číslo drobného majetku (i z dřívější evidence)</dt>
          <dd className="m-0 font-mono tabular-nums">{lastGenNumber}</dd>
          <dt className="text-[var(--mj-ink-muted)]">První číslo z aplikace</dt>
          <dd className="m-0 font-mono font-bold tabular-nums">{newStart}</dd>
        </dl>
        <p className="m-0 mt-3 text-[14px] leading-5">
          Čísla od {newStart} výš bude přidělovat jen aplikace — jinde je pro drobný majetek už nepoužívejte.
          Jakmile aplikace číslo vydá, start už nejde snížit pod něj.
        </p>
      </EquipmentDialog>
    </>
  );
}
