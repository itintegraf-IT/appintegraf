"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CHOICE } from "../../_components/FormLayout";
import { Alert } from "../../_components/ui/Alert";
import { Badge } from "../../_components/ui/Badge";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { Field, Input } from "../../_components/ui/Field";
import { Select } from "../../_components/ui/Select";
import { Table, TBody, TD, TH, THead, TR } from "../../_components/ui/Table";
import { SettingsPageHeader } from "../_components/SettingsShell";

/*
 * Vzhled (Task 15, artboard Nastaveni): formulář skupiny v kartě (popisky polí místo dřívějších placeholderů se
 * stejným textem), tabulka sady, stav jako štítek. Jediná červená akce je Přidat skupinu / Uložit změny;
 * akce řádků jako tiché tlačítka.
 */

type Category = {
  id: number;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean | null;
  responsible_user_id: number | null;
  /** false = skupina se štítky nepolepuje (auta, budovy, software). */
  label_required: boolean;
  users_responsible: { id: number; first_name: string; last_name: string } | null;
  _count?: { equipment_items: number };
};

type UserOpt = { id: number; first_name: string; last_name: string };

const emptyForm = {
  name: "",
  code: "",
  description: "",
  responsible_user_id: "",
  label_required: true,
};

export default function CategoriesSettingsClient() {
  const [rows, setRows] = useState<Category[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  const load = () => {
    fetch("/api/equipment/categories?all=1")
      .then((r) => r.json())
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch(() => setError("Chyba načtení"));
    fetch("/api/equipment/users")
      .then((r) => r.json())
      .then((d) => setUsers(Array.isArray(d) ? d : d.users ?? []))
      .catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, []);

  const resetForm = () => {
    setEditing(null);
    setForm(emptyForm);
  };

  const startEdit = (r: Category) => {
    setError("");
    setOkMsg("");
    setEditing(r);
    setForm({
      name: r.name,
      code: r.code,
      description: r.description ?? "",
      responsible_user_id: r.responsible_user_id ? String(r.responsible_user_id) : "",
      label_required: r.label_required !== false,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const save = async () => {
    setError("");
    setOkMsg("");
    const name = form.name.trim();
    const code = form.code.trim();
    if (!name || !code) {
      setError("Název a kód jsou povinné.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        editing ? `/api/equipment/categories/${editing.id}` : "/api/equipment/categories",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            code,
            description: form.description.trim() || null,
            responsible_user_id: form.responsible_user_id || null,
            label_required: form.label_required,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Chyba uložení");
        return;
      }
      setOkMsg(editing ? "Skupina upravena." : "Skupina vytvořena.");
      resetForm();
      load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r: Category) => {
    const itemCount = r._count?.equipment_items ?? 0;
    if (itemCount > 0) {
      if (
        !window.confirm(
          `Skupina „${r.name}“ obsahuje ${itemCount} položek a nelze ji smazat. Chcete ji deaktivovat?`
        )
      ) {
        return;
      }
      setError("");
      setOkMsg("");
      const res = await fetch(`/api/equipment/categories/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Chyba deaktivace");
        return;
      }
      setOkMsg("Skupina deaktivována.");
      if (editing?.id === r.id) resetForm();
      load();
      return;
    }

    if (!window.confirm(`Opravdu smazat skupinu „${r.name}“ (${r.code})?`)) return;

    setError("");
    setOkMsg("");
    const res = await fetch(`/api/equipment/categories/${r.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Chyba mazání");
      return;
    }
    setOkMsg("Skupina smazána.");
    if (editing?.id === r.id) resetForm();
    load();
  };

  const reactivate = async (r: Category) => {
    setError("");
    setOkMsg("");
    const res = await fetch(`/api/equipment/categories/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Chyba obnovení");
      return;
    }
    setOkMsg("Skupina obnovena.");
    load();
  };

  return (
    <>
      <SettingsPageHeader
        crumb="Skupiny majetku"
        title="Skupiny majetku"
        subtitle="Přidání, úprava a mazání skupin a zodpovědných uživatelů"
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {okMsg ? <Alert tone="success">{okMsg}</Alert> : null}

      <div ref={formRef} className="scroll-mt-4">
        <Card title={editing ? "Upravit skupinu" : "Nová skupina"} className="max-w-[760px]">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="category-name" label="Název">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field htmlFor="category-code" label="Kód">
              <Input
                className="font-mono uppercase"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </Field>
            <Field htmlFor="category-description" label="Popis" className="sm:col-span-2">
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field htmlFor="category-responsible" label="Zodpovědný uživatel" className="sm:col-span-2">
              <Select
                id="category-responsible"
                value={form.responsible_user_id}
                onChange={(value) => setForm({ ...form, responsible_user_id: value })}
                allLabel="— Zodpovědný uživatel —"
                options={users.map((u) => ({ value: String(u.id), label: `${u.last_name} ${u.first_name}` }))}
              />
            </Field>
            <label className="flex min-h-11 items-start gap-2 text-[14px] leading-5 text-[var(--mj-ink)] sm:col-span-2">
              <input
                type="checkbox"
                className={cn(CHOICE, "mt-0.5 h-5 w-5")}
                checked={form.label_required}
                onChange={(e) => setForm({ ...form, label_required: e.target.checked })}
              />
              <span>
                Tisknout štítky
                <span className="block text-[var(--mj-ink-muted)]">
                  Vypněte u skupin, které se inventarizují podle dokladů (auta, budovy, software) — nebudou ve filtru Bez
                  štítku.
                </span>
              </span>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" disabled={saving} onClick={() => void save()}>
              {saving ? "Ukládám…" : editing ? "Uložit změny" : "Přidat skupinu"}
            </Button>
            {editing ? <Button onClick={resetForm}>Zrušit</Button> : null}
          </div>
        </Card>
      </div>

      <Table className="min-w-full">
        <THead>
          <tr>
            <TH>Název</TH>
            <TH>Kód</TH>
            <TH>Zodpovědný</TH>
            <TH numeric>Položek</TH>
            <TH>Štítky</TH>
            <TH>Stav</TH>
            <TH>Akce</TH>
          </tr>
        </THead>
        <TBody>
          {rows.length === 0 ? (
            <tr>
              <TD colSpan={7} className="py-6 text-center text-[var(--mj-ink-muted)]">
                Zatím žádné skupiny. Přidejte první výše.
              </TD>
            </tr>
          ) : (
            rows.map((r) => {
              const active = r.is_active !== false;
              return (
                <TR key={r.id} className={active ? undefined : "[&>td]:bg-[var(--mj-surface-sunken)] [&>td]:text-[var(--mj-ink-muted)]"}>
                  <TD>{r.name}</TD>
                  <TD className="font-mono">{r.code}</TD>
                  <TD>
                    {r.users_responsible
                      ? `${r.users_responsible.last_name} ${r.users_responsible.first_name}`
                      : "—"}
                  </TD>
                  <TD numeric>{r._count?.equipment_items ?? 0}</TD>
                  <TD>{r.label_required === false ? "ne" : "ano"}</TD>
                  <TD>
                    {active ? <Badge tone="success">Aktivní</Badge> : <Badge tone="neutral">Neaktivní</Badge>}
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" onClick={() => startEdit(r)}>
                        Upravit
                      </Button>
                      {active ? (
                        <Button size="sm" variant="ghost" onClick={() => void remove(r)}>
                          {(r._count?.equipment_items ?? 0) > 0 ? "Deaktivovat" : "Smazat"}
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => void reactivate(r)}>
                          Obnovit
                        </Button>
                      )}
                    </div>
                  </TD>
                </TR>
              );
            })
          )}
        </TBody>
      </Table>
    </>
  );
}
