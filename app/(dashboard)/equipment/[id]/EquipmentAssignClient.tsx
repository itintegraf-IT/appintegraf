"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CircleAlert, UserPlus, RotateCcw, Printer } from "lucide-react";
import { EQUIPMENT_ITEM_STATUS, isEquipmentAssignedStatus } from "@/lib/equipment-status";
import { askSendEquipmentMovementNotify } from "@/lib/equipment/ask-send-notify";
import { Select } from "../_components/ui/Select";
import { Button } from "../_components/ui/Button";
import { Card } from "../_components/ui/Card";
import { Field, Textarea } from "../_components/ui/Field";
import { KeyValue } from "../_components/ui/KeyValue";

/** Odkaz na protokol (textový odkaz v barvě textu, ne hlavní akce). */
const PROTOCOL_LINK =
  "inline-flex w-fit items-center gap-2 text-[14px] leading-5 text-[var(--mj-ink)] underline underline-offset-2 hover:text-[var(--mj-ink-muted)]";

type User = { id: number; first_name: string; last_name: string };

type Props = {
  equipmentId: number;
  /** ID řádku equipment_assignments — stejné jako PHP assignment_id v URL protokolů */
  assignmentId: number | null;
  status: string | null;
  canAssign: boolean;
  canReturn: boolean;
  assignedTo: { first_name: string; last_name: string } | null;
  assignedAt: string | null;
};

export function EquipmentAssignClient({
  equipmentId,
  assignmentId,
  status,
  canAssign,
  canReturn,
  assignedTo,
  assignedAt,
}: Props) {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [showAssignForm, setShowAssignForm] = useState(false);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isAssigned = isEquipmentAssignedStatus(status) && assignedTo;
  const isAvailable = status === EQUIPMENT_ITEM_STATUS.SKLADEM;

  useEffect(() => {
    if (canAssign && showAssignForm) {
      fetch("/api/equipment/users")
        .then((r) => r.json())
        .then((data) => (Array.isArray(data) ? setUsers(data) : setUsers([])))
        .catch(() => setUsers([]));
    }
  }, [canAssign, showAssignForm]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignUserId) return;
    const notify = askSendEquipmentMovementNotify();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/equipment/${equipmentId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: parseInt(assignUserId, 10),
          notes: assignNotes || undefined,
          notify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Chyba při přiřazování");
        setLoading(false);
        return;
      }
      const newAid = typeof data.assignmentId === "number" ? data.assignmentId : null;
      if (newAid != null) {
        window.open(
          `/equipment/protokol/predani?assignmentId=${newAid}`,
          "_blank",
          "noopener,noreferrer",
        );
      }
      setShowAssignForm(false);
      setAssignUserId("");
      setAssignNotes("");
      router.refresh();
    } catch {
      setError("Chyba při přiřazování");
    }
    setLoading(false);
  };

  const handleReturn = async () => {
    if (!confirm("Opravdu chcete vrátit toto vybavení?")) return;
    const notify = askSendEquipmentMovementNotify();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/equipment/${equipmentId}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notify }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Chyba při vracení");
        setLoading(false);
        return;
      }
      const aid = typeof data.assignmentId === "number" ? data.assignmentId : null;
      if (aid != null) {
        window.open(`/equipment/protokol/vraceni?assignmentId=${aid}`, "_blank", "noopener,noreferrer");
      }
      router.refresh();
    } catch {
      setError("Chyba při vracení");
    }
    setLoading(false);
  };

  const formatDate = (s: string | null) =>
    s ? new Date(s).toLocaleDateString("cs-CZ", { dateStyle: "medium" }) : "-";

  if (!canAssign && !canReturn && !isAssigned) return null;

  return (
    <Card title="Držitel">
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-danger)] bg-[var(--mj-danger-soft)] px-3 py-2 text-[14px] leading-5 text-[var(--mj-danger)]">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{error}</span>
        </div>
      )}

      {isAssigned && (
        <KeyValue
          className="mb-4"
          rows={[
            { label: "Přiřazeno", value: assignedTo ? `${assignedTo.first_name} ${assignedTo.last_name}` : "-" },
            ...(assignedAt ? [{ label: "Od", value: formatDate(assignedAt) }] : []),
          ]}
        />
      )}

      {isAssigned && assignmentId != null && (
        <div className="mb-4 flex flex-col gap-1.5">
          <Link
            href={`/equipment/protokol/predani?assignmentId=${assignmentId}`}
            target="_blank"
            rel="noopener noreferrer"
            className={PROTOCOL_LINK}
          >
            <Printer className="h-4 w-4" aria-hidden />
            Předávací protokol
          </Link>
          <Link
            href={`/equipment/protokol/vraceni?assignmentId=${assignmentId}`}
            target="_blank"
            rel="noopener noreferrer"
            className={PROTOCOL_LINK}
          >
            <Printer className="h-4 w-4" aria-hidden />
            Protokol o vrácení
          </Link>
        </div>
      )}

      {isAssigned && canReturn && (
        <Button onClick={handleReturn} disabled={loading} aria-busy={loading || undefined} className="w-full">
          <RotateCcw className="h-4 w-4" aria-hidden />
          {loading ? "Vracím…" : "Vrátit vybavení"}
        </Button>
      )}

      {isAvailable && canAssign && !showAssignForm && (
        <Button onClick={() => setShowAssignForm(true)} className="w-full">
          <UserPlus className="h-4 w-4" aria-hidden />
          Přiřadit držiteli
        </Button>
      )}

      {isAvailable && canAssign && showAssignForm && (
        <form
          onSubmit={handleAssign}
          className="flex flex-col gap-4 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] p-4"
        >
          <Field label="Držitel" htmlFor="assign-user" required>
            <Select
              id="assign-user"
              required
              value={assignUserId}
              onChange={setAssignUserId}
              placeholder="Vyberte uživatele"
              options={users.map((u) => ({ value: String(u.id), label: `${u.last_name} ${u.first_name}` }))}
            />
          </Field>
          <Field label="Poznámka (volitelné)" htmlFor="assign-notes">
            <Textarea
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
              rows={2}
              placeholder="Poznámka k přiřazení…"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={loading || !assignUserId} aria-busy={loading || undefined}>
              {loading ? "Přiřazuji…" : "Přiřadit"}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setShowAssignForm(false);
                setAssignUserId("");
                setAssignNotes("");
                setError("");
              }}
            >
              Zrušit
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
