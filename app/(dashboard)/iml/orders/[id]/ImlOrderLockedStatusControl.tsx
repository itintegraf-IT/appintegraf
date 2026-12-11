"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  IML_ORDER_STATUSES,
  IML_ORDER_STATUS_RELEASED,
  imlOrderStatusLabel,
  normalizeImlOrderStatus,
} from "@/lib/iml-constants";

type Props = {
  orderId: number;
  currentStatus: string;
  canUnlock: boolean;
  /** Po úspěšné změně (např. client edit page). Jinak router.refresh(). */
  onStatusChanged?: (newStatus: string) => void;
};

/** Select stavu na detailu zamčené objednávky (jen s oprávněním unlock). */
export function ImlOrderLockedStatusControl({
  orderId,
  currentStatus,
  canUnlock,
  onStatusChanged,
}: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(
    IML_ORDER_STATUSES.includes(currentStatus as (typeof IML_ORDER_STATUSES)[number])
      ? currentStatus
      : normalizeImlOrderStatus(currentStatus)
  );

  if (!canUnlock) {
    return (
      <span className="rounded bg-amber-100 px-2 py-0.5 text-sm text-amber-900">
        {imlOrderStatusLabel(status)}
      </span>
    );
  }

  const handleChange = async (next: string) => {
    if (next === status) return;
    const prev = status;
    setStatus(next);
    setSaving(true);
    try {
      const res = await fetch(`/api/iml/orders/${orderId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        setStatus(prev);
        const data = await res.json().catch(() => ({}));
        alert(data.error ?? "Změna stavu selhala");
        return;
      }
      if (onStatusChanged) onStatusChanged(next);
      else router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <select
      value={status}
      disabled={saving}
      onChange={(e) => void handleChange(e.target.value)}
      title="Změna stavu odemkne objednávku"
      className="rounded border border-amber-300 bg-white px-2 py-1 text-sm"
    >
      {IML_ORDER_STATUSES.map((s) => (
        <option key={s} value={s}>
          {imlOrderStatusLabel(s)}
          {s === IML_ORDER_STATUS_RELEASED ? " (zamčeno)" : ""}
        </option>
      ))}
    </select>
  );
}
