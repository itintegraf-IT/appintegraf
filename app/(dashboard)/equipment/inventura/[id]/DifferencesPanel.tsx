"use client";

import { CheckCircle2, CircleAlert, Hash, MapPin } from "lucide-react";
import { DIALOG_TOUCH } from "../../_components/EquipmentDialog";
import { EquipmentTransferModal } from "../../_components/EquipmentTransferModal";
import { Button, buttonClasses } from "../../_components/ui/Button";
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
import { FieldLineRow, LineRooms, OFFICE_HINT } from "./FieldUi";

type Room = { id: number; name: string; code: string };

/*
 * Kancelářská část inventury skupiny (běžné téma, prvky sady): variantu terénu nenese, takže v tmavém
 * režimu následuje téma modulu. Tlačítka sady `secondary`, na telefonu 44 px (`DIALOG_TOUCH`); červená hlavní
 * akce tu není (akce rozdílů jsou rovnocenné).
 */
const ACTION = DIALOG_TOUCH;
const LIST =
  "m-0 list-none divide-y divide-[color:var(--mj-line)] rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-0";
const HEADING = "m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]";
/** Chybějící údaj (vysvětlení, počet): ikona + tučný text v `--mj-danger`. */
const NEEDS = "m-0 flex items-center gap-1.5 font-bold text-[var(--mj-danger)]";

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
    <div className="flex flex-col gap-6">
      <section aria-labelledby="inv-diff-heading" className="flex flex-col gap-2">
        <h2 id="inv-diff-heading" className={HEADING}>
          Rozdíly ({differences.length})
        </h2>
        {differences.length === 0 ? (
          <p className="m-0 flex items-center gap-2 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--mj-success)]" aria-hidden />
            Žádné rozdíly — vše nalezeno na svém místě.
          </p>
        ) : (
          <ul className={LIST}>
            {differences.map((line) => {
              const missingExplanation = needsExplanation(line);
              const missingCount = needsCount(line);
              return (
                <FieldLineRow
                  key={line.id}
                  line={line}
                  detail={
                    <div className="flex flex-col gap-1 text-[13px] leading-[18px] text-[var(--mj-ink)]">
                      {/* Nalezený řádek je mezi rozdíly jen kvůli počtu — řekne to popisek (jiný počet / zbývá spočítat). */}
                      {line.status === "found" && !missingCount ? (
                        <p className="m-0 font-bold">{differenceLabel(line)}</p>
                      ) : null}
                      {missingCount ? (
                        <p className={NEEDS}>
                          <Hash className="h-4 w-4 shrink-0" aria-hidden />
                          Zbývá spočítat — zadejte zjištěný počet
                        </p>
                      ) : null}
                      <LineRooms line={line} />
                      {line.status === "missing" && line.expectedRoomName ? (
                        <p className={OFFICE_HINT}>Evidováno: {line.expectedRoomName}</p>
                      ) : null}
                      {line.explanation ? (
                        <p className="m-0 break-words">
                          <span className="text-[var(--mj-ink-muted)]">Vysvětlení:</span> {line.explanation}
                        </p>
                      ) : missingExplanation ? (
                        <p className={NEEDS}>
                          <CircleAlert className="h-4 w-4 shrink-0" aria-hidden />
                          Chybí vysvětlení
                        </p>
                      ) : null}
                      {line.proposedAction && PROPOSED_ACTION_LABELS[line.proposedAction] ? (
                        <p className="m-0 text-[var(--mj-ink-muted)]">{PROPOSED_ACTION_LABELS[line.proposedAction]}</p>
                      ) : null}
                      {line.status === "unexpected" && line.foundRoomId != null && !canMoveToFoundRoom(line) ? (
                        <p className={OFFICE_HINT}>V evidenci už je ve zjištěné místnosti.</p>
                      ) : null}
                    </div>
                  }
                  actions={
                    readOnly ? null : (
                      <>
                        {missingCount ? (
                          <Button className={ACTION} onClick={() => onCount(line)}>
                            Zadat počet
                          </Button>
                        ) : null}
                        <Button className={ACTION} onClick={() => onExplain(line)}>
                          {line.explanation ? "Upravit vysvětlení" : "Vysvětlit"}
                        </Button>
                        {line.status === "unexpected" && line.foundRoomId != null ? (
                          <EquipmentTransferModal
                            equipmentId={line.itemId}
                            rooms={rooms}
                            currentRoomId={line.itemRoomId}
                            defaultToRoomId={line.foundRoomId}
                            notifyChoice="checkbox"
                            triggerLabel="Přesunout"
                            triggerClassName={buttonClasses({ variant: "secondary" }, ACTION)}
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
        <section aria-labelledby="inv-assign-heading" className="flex flex-col gap-2">
          <h2 id="inv-assign-heading" className={HEADING}>
            Bez místnosti v evidenci ({assignable.length})
          </h2>
          <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
            Nalezené položky, které v evidenci nemají místnost. Zápis místnosti zjištěné inventurou je první zařazení
            (bez protokolu).
          </p>
          <ul className={LIST}>
            {assignable.map((line) => (
              <FieldLineRow
                key={line.id}
                line={line}
                detail={<p className={OFFICE_HINT}>Zjištěno: {line.foundRoomName}</p>}
                actions={
                  <Button className={ACTION} disabled={busyLineId != null} onClick={() => onAssignRoom(line)}>
                    <MapPin className="h-4 w-4" aria-hidden />
                    {busyLineId === line.id ? "Zapisuji…" : "Zapsat místnost"}
                  </Button>
                }
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
