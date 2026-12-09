"use client";

import { AlertCircle, CheckCircle2, Hash, MapPin } from "lucide-react";
import { EquipmentTransferModal } from "../../_components/EquipmentTransferModal";
import {
  PROPOSED_ACTION_LABELS,
  canAssignRoom,
  canMoveToFoundRoom,
  differenceLabel,
  isDifference,
  needsCount,
  needsExplanation,
  type FieldViewLine,
} from "@/lib/equipment/inventory-field-view";
import { FieldLineRow, LineRooms, secondaryButton } from "./FieldUi";

type Room = { id: number; name: string; code: string };

const ORDER: Record<string, number> = { missing: 0, unexpected: 1, extra: 2, found: 3 };

function sortDifferences(lines: FieldViewLine[]): FieldViewLine[] {
  return lines
    .filter(isDifference)
    .sort(
      (a, b) =>
        Number(needsExplanation(b) || needsCount(b)) - Number(needsExplanation(a) || needsCount(a)) ||
        (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) ||
        a.name.localeCompare(b.name, "cs")
    );
}

/**
 * Rozdíly (chybí, nalezeno jinde, navíc, jiný počet, zbývá spočítat) s vysvětlením a návrhem řešení; u „nalezeno jinde“
 * přesun stávajícím přesunem s protokolem (řádek inventury se tím nemění). Dále položky,
 * kterým jde zapsat místnost zjištěnou inventurou.
 */
export function DifferencesPanel({
  lines,
  rooms,
  readOnly,
  busyLineId,
  onExplain,
  onAssignRoom,
  onCount,
}: {
  lines: FieldViewLine[];
  rooms: Room[];
  readOnly: boolean;
  busyLineId: number | null;
  onExplain: (line: FieldViewLine) => void;
  onAssignRoom: (line: FieldViewLine) => void;
  /** Počítaná položka nalezená bez počtu — otevře dialog zjištěného počtu. */
  onCount: (line: FieldViewLine) => void;
}) {
  const differences = sortDifferences(lines);
  const assignable = readOnly ? [] : lines.filter(canAssignRoom);

  return (
    <div className="space-y-6">
      <section aria-labelledby="inv-diff-heading" className="space-y-2">
        <h2 id="inv-diff-heading" className="text-lg font-semibold">
          Rozdíly ({differences.length})
        </h2>
        {differences.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-(--success)" aria-hidden />
            Žádné rozdíly — vše nalezeno na svém místě.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3">
            {differences.map((line) => {
              const missingExplanation = needsExplanation(line);
              const missingCount = needsCount(line);
              return (
                <FieldLineRow
                  key={line.id}
                  line={line}
                  detail={
                    <div className="space-y-1 text-sm">
                      {/* Nalezený řádek je mezi rozdíly jen kvůli počtu — řekne to popisek (jiný počet / zbývá spočítat). */}
                      {line.status === "found" && !missingCount ? (
                        <p className="font-medium">{differenceLabel(line)}</p>
                      ) : null}
                      {missingCount ? (
                        <p className="flex items-center gap-1.5 font-medium text-primary dark:text-destructive">
                          <Hash className="h-4 w-4 shrink-0" aria-hidden />
                          Zbývá spočítat — zadejte zjištěný počet
                        </p>
                      ) : null}
                      <LineRooms line={line} />
                      {line.status === "missing" && line.expectedRoomName ? (
                        <p className="text-xs text-muted-foreground">Evidováno: {line.expectedRoomName}</p>
                      ) : null}
                      {line.explanation ? (
                        <p className="break-words">
                          <span className="text-muted-foreground">Vysvětlení:</span> {line.explanation}
                        </p>
                      ) : missingExplanation ? (
                        <p className="flex items-center gap-1.5 font-medium text-primary dark:text-destructive">
                          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
                          Chybí vysvětlení
                        </p>
                      ) : null}
                      {line.proposedAction && PROPOSED_ACTION_LABELS[line.proposedAction] ? (
                        <p className="text-muted-foreground">{PROPOSED_ACTION_LABELS[line.proposedAction]}</p>
                      ) : null}
                      {line.status === "unexpected" && line.foundRoomId != null && !canMoveToFoundRoom(line) ? (
                        <p className="text-xs text-muted-foreground">V evidenci už je ve zjištěné místnosti.</p>
                      ) : null}
                    </div>
                  }
                  actions={
                    readOnly ? null : (
                      <>
                        {missingCount ? (
                          <button type="button" className={secondaryButton} onClick={() => onCount(line)}>
                            Zadat počet
                          </button>
                        ) : null}
                        <button type="button" className={secondaryButton} onClick={() => onExplain(line)}>
                          {line.explanation ? "Upravit vysvětlení" : "Vysvětlit"}
                        </button>
                        {line.status === "unexpected" && line.foundRoomId != null ? (
                          <EquipmentTransferModal
                            equipmentId={line.itemId}
                            rooms={rooms}
                            currentRoomId={line.itemRoomId}
                            defaultToRoomId={line.foundRoomId}
                            notifyChoice="checkbox"
                            triggerLabel="Přesunout"
                            triggerClassName={secondaryButton}
                            triggerDisabled={!canMoveToFoundRoom(line)}
                          />
                        ) : null}
                      </>
                    )
                  }
                />
              );
            })}
          </ul>
        )}
      </section>

      {assignable.length > 0 ? (
        <section aria-labelledby="inv-assign-heading" className="space-y-2">
          <h2 id="inv-assign-heading" className="text-lg font-semibold">
            Bez místnosti v evidenci ({assignable.length})
          </h2>
          <p className="text-sm text-muted-foreground">
            Nalezené položky, které v evidenci nemají místnost. Zápis místnosti zjištěné inventurou je první zařazení
            (bez protokolu).
          </p>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3">
            {assignable.map((line) => (
              <FieldLineRow
                key={line.id}
                line={line}
                detail={<p className="text-xs text-muted-foreground">Zjištěno: {line.foundRoomName}</p>}
                actions={
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={busyLineId != null}
                    onClick={() => onAssignRoom(line)}
                  >
                    <MapPin className="h-4 w-4" aria-hidden />
                    {busyLineId === line.id ? "Zapisuji…" : "Zapsat místnost"}
                  </button>
                }
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
