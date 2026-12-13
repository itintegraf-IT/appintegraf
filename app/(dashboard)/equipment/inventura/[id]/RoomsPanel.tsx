"use client";

import { ChevronDown } from "lucide-react";
import type { FieldRoomGroup } from "@/lib/equipment/inventory-field-view";
import { cn } from "@/lib/utils";
import { TERRAIN_HINT } from "../../_components/TerrainScreen";
import { FieldLineRow, LineRooms, ToneIcon } from "./FieldUi";

/**
 * Místnosti skupiny se zbývajícím počtem (rozbalením seznam položek) a „Bez místnosti“.
 * Jen přehled — místnost se otevírá skenem jejího QR kódu.
 *
 * Terénní panel (paleta B, vzor `tb-room` z artboardu Inventura-teren): vždy světlý i v tmavém režimu,
 * řádek místnosti 56 px (dotykový cíl), položky s plnými štítky.
 */
export function RoomsPanel({ groups, openRoomId }: { groups: FieldRoomGroup[]; openRoomId: number | null }) {
  return (
    <div data-module-variant="teren">
      {groups.length === 0 ? (
        <p className={TERRAIN_HINT}>V této inventuře nejsou žádné položky.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-[color:var(--mj-line-strong)] overflow-hidden rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line-strong)] bg-[var(--mj-surface-raised)] p-0">
          {groups.map((g) => {
            const done = g.remaining === 0;
            const isOpen = g.roomId != null && g.roomId === openRoomId;
            return (
              <li key={g.roomId ?? "none"}>
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-1.5 hover:bg-[var(--mj-surface-sunken)] [&::-webkit-details-marker]:hidden">
                    <ToneIcon tone={done ? "success" : "neutral"} className="h-[22px] w-[22px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] leading-[21px] font-bold break-words text-[var(--mj-ink)]">
                        {g.roomName}
                      </span>
                      <span
                        className={cn(
                          "block text-[14px] leading-[19px] tabular-nums",
                          done ? "font-bold text-[var(--mj-success)]" : "text-[var(--mj-ink-muted)]",
                        )}
                      >
                        {done ? "Hotovo" : `Zbývá ${g.remaining} z ${g.total}`}
                        {isOpen ? " · otevřená" : ""}
                      </span>
                    </span>
                    <ChevronDown
                      className="h-5 w-5 shrink-0 text-[var(--mj-ink-muted)] transition-transform group-open:rotate-180 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </summary>
                  <ul className="m-0 list-none px-3 pb-1">
                    {g.lines.map((line) => (
                      <FieldLineRow key={line.id} terrain line={line} detail={<LineRooms terrain line={line} />} />
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
