"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Select } from "../_components/ui/Select";
import { Field } from "../_components/ui/Field";
import { ButtonLink, buttonClasses } from "../_components/ui/Button";
import { ReportSummaryView, reportCsvUrl, reportSummaryUrl, type Summary } from "./ReportSummary";

/**
 * Reporty a sestavy (Task 16): hlavička s rozsahem, Export CSV a Zpět podle artboardu „Protokol (= Reporty)“.
 * Načítání, parametry, CSV i texty beze změny. Export CSV je sekundární tlačítko jako v artboardu:
 * stránka jen zobrazuje, hlavní (červenou) akci nemá.
 */
export default function ReportyClient() {
  const [scope, setScope] = useState("all");
  const [scopeId, setScopeId] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cats, setCats] = useState<{ id: number; name: string }[]>([]);
  const [rooms, setRooms] = useState<{ id: number; name: string; code: string }[]>([]);

  const load = () => {
    fetch(reportSummaryUrl(scope, scopeId))
      .then((r) => r.json())
      .then(setSummary);
  };

  useEffect(() => {
    fetch("/api/equipment/categories")
      .then((r) => r.json())
      .then((d) => setCats(Array.isArray(d) ? d : []));
    fetch("/api/equipment/rooms")
      .then((r) => r.json())
      .then((d) => setRooms(Array.isArray(d) ? d : []));
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, scopeId]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">Reporty a sestavy</h1>
          <p className="m-0 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">Hodnoty majetku dle rozsahu</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Rozsah" htmlFor="report-scope" className="w-44">
            <Select
              id="report-scope"
              aria-label="Rozsah"
              value={scope}
              onChange={(value) => {
                setScope(value);
                setScopeId("");
              }}
              options={[
                { value: "all", label: "Kompletní" },
                { value: "category", label: "Skupina" },
                { value: "room", label: "Místnost" },
              ]}
            />
          </Field>
          {scope === "category" ? (
            <Field label="Skupina" htmlFor="report-scope-category" className="w-60">
              <Select
                id="report-scope-category"
                aria-label="Skupina"
                value={scopeId}
                onChange={setScopeId}
                allLabel="—"
                options={cats.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </Field>
          ) : null}
          {scope === "room" ? (
            <Field label="Místnost" htmlFor="report-scope-room" className="w-60">
              <Select
                id="report-scope-room"
                aria-label="Místnost"
                value={scopeId}
                onChange={setScopeId}
                allLabel="—"
                options={rooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
              />
            </Field>
          ) : null}
          {/* Stahování z API route: obyčejný odkaz jako dřív (ne next/link). */}
          <a href={reportCsvUrl(scope, scopeId)} className={buttonClasses({ variant: "secondary" })}>
            <Download className="h-4 w-4" aria-hidden />
            Export CSV
          </a>
          <ButtonLink href="/equipment">Zpět</ButtonLink>
        </div>
      </div>

      {summary ? (
        <ReportSummaryView summary={summary} />
      ) : (
        <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">Načítání…</p>
      )}
    </div>
  );
}
