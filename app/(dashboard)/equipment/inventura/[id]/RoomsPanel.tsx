"use client";

import { ChevronDown } from "lucide-react";
import type { FieldRoomGroup } from "@/lib/equipment/inventory-field-view";
import { FieldLineRow, LineRooms, ToneIcon } from "./FieldUi";

/**
 * Místnosti skupiny se zbývajícím počtem (rozbalením seznam položek) a „Bez místnosti“.
 * Jen přehled — místnost se otevírá skenem jejího QR kódu.
 */
export function RoomsPanel({ groups, openRoomId }: { groups: FieldRoomGroup[]; openRoomId: number | null }) {
  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">V této inventuře nejsou žádné položky.</p>;
  }
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
      {groups.map((g) => {
        const done = g.remaining === 0;
        const isOpen = g.roomId != null && g.roomId === openRoomId;
        return (
          <li key={g.roomId ?? "none"}>
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
                <ToneIcon tone={done ? "success" : "neutral"} className="h-5 w-5" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words">{g.roomName}</span>
                  <span className="block text-sm text-muted-foreground">
                    {done ? "Hotovo" : `Zbývá ${g.remaining} z ${g.total}`}
                    {isOpen ? " · otevřená" : ""}
                  </span>
                </span>
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <ul className="divide-y divide-border border-t border-border px-3">
                {g.lines.map((line) => (
                  <FieldLineRow key={line.id} line={line} detail={<LineRooms line={line} />} />
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
