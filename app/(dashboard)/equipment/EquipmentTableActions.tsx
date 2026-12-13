"use client";

import Link from "next/link";
import { Eye, Pencil, UserPlus, Printer, FileText, QrCode } from "lucide-react";

import { buttonClasses } from "./_components/ui/Button";

type Props = {
  equipmentId: number;
  /** Aktivní přiřazení – tisk protokolů */
  assignmentId?: number | null;
  canEdit: boolean;
  canAssign: boolean;
  /** Otevře dialog tisku štítku; bez něj vede ikona na kartu položky (tisk tam jde přes dialog s potvrzením). */
  onPrintLabel?: () => void;
};

/** Ikonové tlačítko akce (ghost, 32 × 32 px); název nese `title` i `aria-label`. */
const ICON_ACTION = buttonClasses({ variant: "ghost", size: "sm" }, "h-8 w-8 px-0 text-[var(--mj-ink-muted)] hover:text-[var(--mj-ink)]");

/**
 * Akce řádku přehledu (Detail, Upravit, Přiřadit, Tisk štítku, protokoly). Odkazy, podmínky a cíle jsou
 * stejné jako před redesignem; vzhled ze sady (ghost tlačítka), každá ikona má přístupný název.
 */
export function EquipmentTableActions({
  equipmentId,
  assignmentId = null,
  canEdit,
  canAssign,
  onPrintLabel,
}: Props) {
  return (
    <div className="flex items-center justify-end gap-0.5 whitespace-nowrap">
      <Link href={`/equipment/${equipmentId}`} className={ICON_ACTION} title="Detail" aria-label="Detail">
        <Eye className="h-4 w-4" aria-hidden />
      </Link>
      {canEdit && (
        <Link href={`/equipment/${equipmentId}/edit`} className={ICON_ACTION} title="Upravit" aria-label="Upravit">
          <Pencil className="h-4 w-4" aria-hidden />
        </Link>
      )}
      {canAssign && (
        <Link
          href={`/equipment/${equipmentId}`}
          className={ICON_ACTION}
          title="Přiřadit držiteli"
          aria-label="Přiřadit držiteli"
        >
          <UserPlus className="h-4 w-4" aria-hidden />
        </Link>
      )}
      {onPrintLabel ? (
        <button
          type="button"
          onClick={onPrintLabel}
          className={ICON_ACTION}
          title="Tisk štítku"
          aria-label="Tisk štítku"
        >
          <QrCode className="h-4 w-4" aria-hidden />
        </button>
      ) : (
        <Link
          href={`/equipment/${equipmentId}`}
          className={ICON_ACTION}
          title="Tisk štítku (na kartě položky)"
          aria-label="Tisk štítku na kartě položky"
        >
          <QrCode className="h-4 w-4" aria-hidden />
        </Link>
      )}
      {assignmentId != null && (
        <>
          <Link
            href={`/equipment/protokol/predani?assignmentId=${assignmentId}`}
            target="_blank"
            rel="noopener noreferrer"
            className={ICON_ACTION}
            title="Předávací protokol"
            aria-label="Předávací protokol"
          >
            <Printer className="h-4 w-4" aria-hidden />
          </Link>
          <Link
            href={`/equipment/protokol/vraceni?assignmentId=${assignmentId}`}
            target="_blank"
            rel="noopener noreferrer"
            className={ICON_ACTION}
            title="Protokol o vrácení"
            aria-label="Protokol o vrácení"
          >
            <FileText className="h-4 w-4" aria-hidden />
          </Link>
        </>
      )}
    </div>
  );
}
