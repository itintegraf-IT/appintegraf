import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { EQUIPMENT_ITEM_STATUS } from "@/lib/equipment-status";
import { equipmentAgeFromRecord } from "@/lib/equipment-age";
import { ArrowLeft, Pencil } from "lucide-react";
import { EquipmentAssignClient } from "./EquipmentAssignClient";
import { EquipmentPhotoGallery } from "../_components/EquipmentPhotoGallery";
import { EquipmentDocumentsPanel } from "../_components/EquipmentDocumentsPanel";
import { EquipmentTransferModal } from "../_components/EquipmentTransferModal";
import { EquipmentCodeBadge } from "../_components/EquipmentCodeBadge";
import { EquipmentResponsibleEditor } from "../_components/EquipmentResponsibleEditor";
import { formatEquipmentPrice } from "@/lib/equipment/format-price";
import {
  canAdministerEquipment,
  canManageRegister,
  canReadEquipment,
  canWriteEquipment,
} from "@/lib/equipment/access";
import { costCenterName } from "@/lib/equipment/cost-centers";
import { getItemHistoryCounts, itemDeleteBlockReason } from "@/lib/equipment/item-history";
import { DeleteItemButton } from "./DeleteItemButton";
import { LabelPrintButton } from "../_components/LabelPrintButton";
import { transferHasProtocol, transferSourceLabel } from "@/lib/equipment/transfer-source";
import { equipmentStatusTone } from "../_components/status-tone";
import { Badge } from "../_components/ui/Badge";
import { ButtonLink } from "../_components/ui/Button";
import { Card } from "../_components/ui/Card";
import { KeyValue, type KeyValueRow } from "../_components/ui/KeyValue";
import { Table, TBody, TD, TH, THead, TR } from "../_components/ui/Table";

const historyDate = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Europe/Prague" });
/** Sloupec DATE (UTC půlnoc) — formát v UTC, aby se den neposunul podle časové zóny serveru. */
const dateOnly = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });

/** Středisko jako „1010 – Výroba“; kód mimo číselník jen kódem. */
function fmtCostCenter(code: string | null): string {
  if (!code) return "—";
  const name = costCenterName(code);
  return name ? `${code} – ${name}` : code;
}

function fmtPrice(p: unknown): string {
  return formatEquipmentPrice(p);
}

/** Datum jako dřív (`toLocaleDateString("cs-CZ")`), prázdné jako „—“. */
function fmtLocalDate(d: Date | null): string {
  return d ? new Date(d).toLocaleDateString("cs-CZ") : "—";
}

/** Kódy a čísla (sériové č., inventární č., účet) neproporcionálním písmem jako dřív. */
const MONO = "font-mono";

/** Textový odkaz v obsahu (ne hlavní akce): barva textu a podtržení, bez červené. */
const TEXT_LINK = "text-[var(--mj-ink)] underline underline-offset-2 hover:text-[var(--mj-ink-muted)]";

/** Dva sloupce karet vedle sebe, jakmile se vejdou (artboard Detail), jinak pod sebou. */
const CARD_PAIR = "grid items-start gap-6 grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]";

export default async function EquipmentViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = parseInt((await params).id, 10);
  if (isNaN(id)) notFound();

  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;

  const item = await prisma.equipment_items.findUnique({
    where: { id },
    include: {
      equipment_categories: {
        include: {
          users_responsible: { select: { first_name: true, last_name: true } },
        },
      },
      equipment_rooms: true,
      location_history: {
        orderBy: { transferred_at: "desc" },
        take: 20,
        include: {
          room_from: { select: { code: true, name: true } },
          room_to: { select: { code: true, name: true } },
          users: { select: { first_name: true, last_name: true } },
        },
      },
      equipment_assignments: {
        where: { returned_at: null },
        take: 1,
        include: {
          users_equipment_assignments_user_idTousers: {
            select: { first_name: true, last_name: true },
          },
        },
      },
    },
  });

  if (!item) notFound();
  if (!(await canReadEquipment(userId, item.category_id))) notFound();

  const canWrite = await canWriteEquipment(userId, item.category_id);
  const canAdmin = await canAdministerEquipment(userId);
  const canManage = await canManageRegister(userId);
  const deleteBlockReason = canAdmin
    ? itemDeleteBlockReason(await getItemHistoryCounts(prisma, item.id))
    : null;
  const rooms = await prisma.equipment_rooms.findMany({
    where: { is_active: true },
    orderBy: { code: "asc" },
    select: { id: true, name: true, code: true },
  });

  const activeAssignment = item.equipment_assignments[0];
  const assignedTo = activeAssignment?.users_equipment_assignments_user_idTousers
    ? {
        first_name: activeAssignment.users_equipment_assignments_user_idTousers.first_name,
        last_name: activeAssignment.users_equipment_assignments_user_idTousers.last_name,
      }
    : null;
  const canAssign = canWrite && item.status !== EQUIPMENT_ITEM_STATUS.VYRAZENO;
  const canReturn = canWrite && !!activeAssignment;
  const age = equipmentAgeFromRecord(item.purchase_date, item.created_at);

  const room = item.equipment_rooms
    ? `${item.equipment_rooms.code} – ${item.equipment_rooms.name}`
    : item.location ?? "—";

  const overviewRows: KeyValueRow[] = [
    { label: "Značka / model", value: [item.brand, item.model].filter(Boolean).join(" ") || "—" },
    { label: "Sériové číslo", value: <span className={MONO}>{item.serial_number ?? "—"}</span> },
    {
      label: "Inventární č. / QR",
      value: (
        <span className={MONO}>
          {item.asset_tag ?? "—"} / {item.qr_code ?? "—"}
        </span>
      ),
    },
    { label: "Skupina", value: item.equipment_categories?.name ?? "—" },
    { label: "Místnost", value: room },
    { label: "Status", value: item.status ?? "—" },
    ...(item.quantity != null && item.quantity > 1 ? [{ label: "Množství", value: `${item.quantity} ks` }] : []),
    { label: "Pořizovací cena", value: <span className="font-bold">{fmtPrice(item.purchase_price)}</span> },
  ];

  const purchaseRows: KeyValueRow[] = [
    { label: "Datum nákupu", value: fmtLocalDate(item.purchase_date) },
    { label: "Pořizovací cena", value: fmtPrice(item.purchase_price) },
    { label: "Dodavatel", value: item.supplier ?? "—" },
    { label: "Číslo faktury", value: item.invoice_number ?? "—" },
    { label: "Záruka do", value: fmtLocalDate(item.warranty_until) },
    { label: "Poslední servis", value: fmtLocalDate(item.last_service_at) },
    { label: "Stáří", value: age.text },
    { label: "Datum zařazení", value: item.in_service_date ? dateOnly.format(item.in_service_date) : "—" },
    { label: "Středisko", value: fmtCostCenter(item.cost_center) },
    { label: "Účet", value: <span className={MONO}>{item.gl_account ?? "—"}</span> },
    ...(item.status === EQUIPMENT_ITEM_STATUS.VYRAZENO
      ? [{ label: "Doklad k vyřazení", value: item.disposal_document ?? "—" }]
      : []),
  ];

  const noteRows: KeyValueRow[] = [
    ...(item.description ? [{ label: "Popis", value: item.description }] : []),
    ...(item.notes ? [{ label: "Poznámky", value: item.notes }] : []),
    ...(item.disposed_at
      ? [
          {
            label: "Vyřazeno",
            value: `${new Date(item.disposed_at).toLocaleDateString("cs-CZ")}${item.disposal_reason ? ` – ${item.disposal_reason}` : ""}`,
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Link
            href="/equipment"
            className="inline-flex w-fit items-center gap-1 text-[13px] leading-[18px] text-[var(--mj-ink-muted)] no-underline hover:text-[var(--mj-ink)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Zpět
          </Link>
          <p className="m-0 text-[12px] leading-4 font-bold tracking-[0.08em] uppercase text-[var(--mj-ink-muted)]">
            {item.asset_tag ? (
              <>
                Inv. č. <span className="font-mono tracking-normal text-[var(--mj-ink)]">{item.asset_tag}</span>
              </>
            ) : (
              "Bez inventárního čísla"
            )}
            {item.equipment_categories?.name ? ` · ${item.equipment_categories.name}` : ""}
          </p>
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)] [overflow-wrap:anywhere]">
            {item.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
            {item.status ? <Badge tone={equipmentStatusTone(item.status)}>{item.status}</Badge> : null}
            {item.equipment_rooms || item.location ? <span>{room}</span> : null}
            {item.purchase_price != null ? (
              <span className="font-bold tabular-nums lining-nums text-[var(--mj-ink)]">{fmtPrice(item.purchase_price)}</span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {item.qr_code ? (
            <LabelPrintButton
              kind="item"
              id={item.id}
              printedAt={item.label_printed_at ? item.label_printed_at.toISOString() : null}
              canConfirm={canWrite}
            />
          ) : null}
          {canWrite && item.status !== EQUIPMENT_ITEM_STATUS.VYRAZENO ? (
            <EquipmentTransferModal
              equipmentId={item.id}
              rooms={rooms}
              currentRoomId={item.room_id}
            />
          ) : null}
          {canAdmin ? (
            <DeleteItemButton equipmentId={item.id} itemName={item.name} blockReason={deleteBlockReason} />
          ) : null}
          {canWrite ? (
            <ButtonLink href={`/equipment/${item.id}/edit`} variant="primary">
              <Pencil className="h-4 w-4" aria-hidden />
              Upravit
            </ButtonLink>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <div className={CARD_PAIR}>
            <Card title="Přehled">
              <KeyValue rows={overviewRows} />
            </Card>
            <Card title="Nákup a hodnota">
              <KeyValue rows={purchaseRows} />
              {canManage && item.origin_note ? (
                <details className="mt-3 text-[14px] leading-5">
                  <summary className="cursor-pointer font-bold">Původ záznamu</summary>
                  <p className="m-0 mt-1.5 whitespace-pre-wrap text-[var(--mj-ink-muted)]">{item.origin_note}</p>
                </details>
              ) : null}
            </Card>
          </div>

          <Card title="Historie přesunů">
            {item.location_history.length === 0 ? (
              <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">Zatím bez přesunů.</p>
            ) : (
              <Table dense wrapClassName="rounded-none border-0 bg-transparent">
                <THead>
                  <TR>
                    <TH>Datum</TH>
                    <TH>Odkud</TH>
                    <TH>Kam</TH>
                    <TH>Způsob</TH>
                    <TH>Zapsal</TH>
                    <TH className="text-right">
                      <span className="sr-only">Protokol</span>
                    </TH>
                  </TR>
                </THead>
                <TBody>
                  {item.location_history.map((h) => (
                    <TR key={h.id}>
                      <TD className="whitespace-nowrap tabular-nums lining-nums">{historyDate.format(h.transferred_at)}</TD>
                      <TD className="whitespace-nowrap">{h.room_from ? `${h.room_from.code}` : "—"}</TD>
                      <TD>
                        {h.room_to.code} – {h.room_to.name}
                      </TD>
                      <TD>{transferSourceLabel(h.source)}</TD>
                      <TD>
                        {h.users.last_name} {h.users.first_name}
                      </TD>
                      <TD className="whitespace-nowrap text-right">
                        {!transferHasProtocol(h.source) ? null : (
                          <a href={`/equipment/protokol/presun-mistnosti?historyId=${h.id}`} className={TEXT_LINK}>
                            Protokol
                          </a>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          <div className={CARD_PAIR}>
            <EquipmentPhotoGallery equipmentId={item.id} canWrite={canWrite} />
            <EquipmentDocumentsPanel equipmentId={item.id} canWrite={canWrite} />
          </div>
        </div>

        <aside className="flex min-w-0 flex-[1_1_340px] flex-col gap-6 lg:max-w-[380px]">
          {item.asset_tag || item.qr_code ? (
            <EquipmentCodeBadge
              primaryLabel="Inventární č."
              primaryCode={item.asset_tag ?? item.qr_code!}
              secondaryCode={
                item.asset_tag && item.qr_code && item.asset_tag !== item.qr_code
                  ? item.qr_code
                  : null
              }
              qrSrc={
                item.qr_code
                  ? `/api/equipment/qr?code=${encodeURIComponent(item.qr_code)}`
                  : null
              }
            />
          ) : null}
          <EquipmentAssignClient
            equipmentId={item.id}
            assignmentId={activeAssignment?.id ?? null}
            status={item.status}
            canAssign={canAssign && !activeAssignment}
            canReturn={canReturn}
            assignedTo={assignedTo}
            assignedAt={activeAssignment?.assigned_at ? activeAssignment.assigned_at.toISOString() : null}
          />
          <Card>
            <EquipmentResponsibleEditor
              categoryId={item.equipment_categories.id}
              categoryName={item.equipment_categories.name}
              currentUserId={item.equipment_categories.responsible_user_id}
              currentPerson={item.equipment_categories.users_responsible}
              canEdit={canAdmin}
            />
            <p className="m-0 mt-3 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
              Držitel je osoba, která má tento kus u sebe. Zodpovědná osoba výše platí pro celou
              skupinu majetku.
            </p>
          </Card>
          {(item.description || item.notes || item.disposal_reason) && (
            <Card title="Poznámky a vyřazení">
              {noteRows.length > 0 ? <KeyValue rows={noteRows} /> : null}
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
