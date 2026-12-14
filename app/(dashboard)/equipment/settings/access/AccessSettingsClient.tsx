"use client";

import { useEffect, useState } from "react";
import { CHOICE } from "../../_components/FormLayout";
import { Alert } from "../../_components/ui/Alert";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { Field } from "../../_components/ui/Field";
import { Select } from "../../_components/ui/Select";
import { SettingsPageHeader } from "../_components/SettingsShell";

/*
 * Vzhled (Task 15, artboard Nastaveni): karta s výběrem uživatele a skupin, jediná červená akce Uložit přístupy,
 * karta Aktuální nahlížení. Hláška „Uloženo.“ jako úspěch, chyba serveru jako chyba (dřív obojí zeleně).
 */

type Cat = { id: number; name: string; code: string };
type AccessRow = {
  user: { id: number; first_name: string; last_name: string; email: string };
  categories: Cat[];
};
type UserOpt = { id: number; first_name: string; last_name: string };

export default function AccessSettingsClient() {
  const [rows, setRows] = useState<AccessRow[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [userId, setUserId] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [msg, setMsg] = useState("");

  const load = () => {
    fetch("/api/equipment/access")
      .then((r) => r.json())
      .then((d) => setRows(Array.isArray(d) ? d : []));
    fetch("/api/equipment/categories")
      .then((r) => r.json())
      .then((d) => setCats(Array.isArray(d) ? d : []));
    fetch("/api/equipment/users")
      .then((r) => r.json())
      .then((d) => setUsers(Array.isArray(d) ? d : d.users ?? []));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!userId) {
      setSelected([]);
      return;
    }
    const existing = rows.find((r) => r.user.id === parseInt(userId, 10));
    setSelected(existing ? existing.categories.map((c) => c.id) : []);
  }, [userId, rows]);

  const save = async () => {
    setMsg("");
    const res = await fetch("/api/equipment/access", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: parseInt(userId, 10), category_ids: selected }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setMsg(d.error ?? "Chyba");
      return;
    }
    setMsg("Uloženo.");
    load();
  };

  const toggle = (id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <>
      <SettingsPageHeader
        crumb="Přístupy"
        title="Přístupy nahlížení"
        subtitle="Přiřazení skupin majetku uživatelům (read)"
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />

      <Card>
        <div className="flex flex-col gap-4">
          <Field htmlFor="access-user" label="Uživatel">
            <Select
              id="access-user"
              value={userId}
              onChange={setUserId}
              allLabel="— Vyberte uživatele —"
              options={users.map((u) => ({ value: String(u.id), label: `${u.last_name} ${u.first_name}` }))}
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            {cats.map((c) => (
              <label key={c.id} className="flex min-h-9 items-center gap-2 text-[14px] leading-5 text-[var(--mj-ink)]">
                <input
                  type="checkbox"
                  className={CHOICE}
                  checked={selected.includes(c.id)}
                  onChange={() => toggle(c.id)}
                />
                {c.name} ({c.code})
              </label>
            ))}
          </div>
          <div>
            <Button variant="primary" disabled={!userId} onClick={() => void save()}>
              Uložit přístupy
            </Button>
          </div>
          {msg ? <Alert tone={msg === "Uloženo." ? "success" : "danger"}>{msg}</Alert> : null}
        </div>
      </Card>

      <Card title="Aktuální nahlížení">
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px] leading-5">
          {rows.map((r) => (
            <li key={r.user.id}>
              <strong>
                {r.user.last_name} {r.user.first_name}
              </strong>
              : {r.categories.map((c) => c.name).join(", ") || "—"}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
