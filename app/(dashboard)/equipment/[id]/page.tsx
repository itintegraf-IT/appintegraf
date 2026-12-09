import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { EQUIPMENT_ITEM_STATUS } from "@/lib/equipment-status";
import { equipmentAgeFromRecord } from "@/lib/equipment-age";
import { ArrowLeft } from "lucide-react";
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

  return (
    <div className="space-y-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{item.name}</h1>
          <p className="mt-1 text-gray-600">
            {item.asset_tag ?? "Bez inventárního čísla"} · {item.status}
            {item.purchase_price != null ? ` · ${fmtPrice(item.purchase_price)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite ? (
            <Link
              href={`/equipment/${item.id}/edit`}
              className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
            >
              Upravit
            </Link>
          ) : null}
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
          <Link
            href="/equipment"
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Zpět
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 font-semibold">Přehled</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm text-gray-500">Značka / model</p>
                <p className="font-medium">
                  {[item.brand, item.model].filter(Boolean).join(" ") || "—"}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Sériové číslo</p>
                <p className="font-mono">{item.serial_number ?? "—"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Inventární č. / QR</p>
                <p className="font-mono text-sm">
                  {item.asset_tag ?? "—"} / {item.qr_code ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Skupina</p>
                <p className="font-medium">{item.equipment_categories?.name ?? "—"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Místnost</p>
                <p className="font-medium">
                  {item.equipment_rooms
                    ? `${item.equipment_rooms.code} – ${item.equipment_rooms.name}`
                    : item.location ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Status</p>
                <p className="font-medium">{item.status ?? "—"}</p>
              </div>
              {item.quantity != null && item.quantity > 1 ? (
                <div>
                  <p className="text-sm text-gray-500">Množství</p>
                  <p className="font-medium">{item.quantity} ks</p>
                </div>
              ) : null}
              <div>
                <p className="text-sm text-gray-500">Pořizovací cena</p>
                <p className="text-lg font-semibold text-gray-900">{fmtPrice(item.purchase_price)}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 font-semibold">Nákup a hodnota</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm text-gray-500">Datum nákupu</p>
                <p>
                  {item.purchase_date
                    ? new Date(item.purchase_date).toLocaleDateString("cs-CZ")
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Pořizovací cena</p>
                <p className="font-medium">{fmtPrice(item.purchase_price)}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Dodavatel</p>
                <p>{item.supplier ?? "—"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Číslo faktury</p>
                <p>{item.invoice_number ?? "—"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Záruka do</p>
                <p>
                  {item.warranty_until
                    ? new Date(item.warranty_until).toLocaleDateString("cs-CZ")
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Poslední servis</p>
                <p>
                  {item.last_service_at
                    ? new Date(item.last_service_at).toLocaleDateString("cs-CZ")
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Stáří</p>
                <p className="font-medium">{age.text}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Datum zařazení</p>
                <p>{item.in_service_date ? dateOnly.format(item.in_service_date) : "—"}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Středisko</p>
                <p>{fmtCostCenter(item.cost_center)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Účet</p>
                <p className="font-mono">{item.gl_account ?? "—"}</p>
              </div>
              {item.status === EQUIPMENT_ITEM_STATUS.VYRAZENO ? (
                <div>
                  <p className="text-sm text-muted-foreground">Doklad k vyřazení</p>
                  <p>{item.disposal_document ?? "—"}</p>
                </div>
              ) : null}
            </div>
            {canManage && item.origin_note ? (
              <details className="mt-4 rounded-lg border border-border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Původ záznamu</summary>
                <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{item.origin_note}</p>
              </details>
            ) : null}
          </div>

          {(item.description || item.notes || item.disposal_reason) && (
            <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-3">
              <h2 className="font-semibold">Poznámky a vyřazení</h2>
              {item.description ? (
                <div>
                  <p className="text-sm text-gray-500">Popis</p>
                  <p>{item.description}</p>
                </div>
              ) : null}
              {item.notes ? (
                <div>
                  <p className="text-sm text-gray-500">Poznámky</p>
                  <p>{item.notes}</p>
                </div>
              ) : null}
              {item.disposed_at ? (
                <div>
                  <p className="text-sm text-gray-500">Vyřazeno</p>
                  <p>
                    {new Date(item.disposed_at).toLocaleDateString("cs-CZ")}
                    {item.disposal_reason ? ` – ${item.disposal_reason}` : ""}
                  </p>
                </div>
              ) : null}
            </div>
          )}

          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 font-semibold">Historie přesunů</h2>
            {item.location_history.length === 0 ? (
              <p className="text-sm text-gray-500">Zatím bez přesunů.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {item.location_history.map((h) => (
                  <li key={h.id} className="flex flex-wrap justify-between gap-2 border-b pb-2">
                    <span>
                      {h.room_from
                        ? `${h.room_from.code}`
                        : "—"}{" "}
                      → {h.room_to.code} – {h.room_to.name}
                      <span className="text-gray-500">
                        {" "}
                        ({historyDate.format(h.transferred_at)} · {transferSourceLabel(h.source)} · {h.users.last_name}{" "}
                        {h.users.first_name})
                      </span>
                    </span>
                    {!transferHasProtocol(h.source) ? null : (
                      <a
                        href={`/equipment/protokol/presun-mistnosti?historyId=${h.id}`}
                        className="text-red-700 hover:underline"
                      >
                        Protokol
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <EquipmentPhotoGallery equipmentId={item.id} canWrite={canWrite} />
          <EquipmentDocumentsPanel equipmentId={item.id} canWrite={canWrite} />
        </div>

        <div className="space-y-4">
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
          <div className="rounded-xl border bg-white p-4 text-sm shadow-sm">
            <EquipmentResponsibleEditor
              categoryId={item.equipment_categories.id}
              categoryName={item.equipment_categories.name}
              currentUserId={item.equipment_categories.responsible_user_id}
              currentPerson={item.equipment_categories.users_responsible}
              canEdit={canAdmin}
            />
          </div>
        </div>
      </div>

      <p className="text-sm text-gray-600">
        Držitel je osoba, která má tento kus u sebe. Zodpovědná osoba výše platí pro celou
        skupinu majetku.
      </p>
      <EquipmentAssignClient
        equipmentId={item.id}
        assignmentId={activeAssignment?.id ?? null}
        status={item.status}
        canAssign={canAssign && !activeAssignment}
        canReturn={canReturn}
        assignedTo={assignedTo}
        assignedAt={activeAssignment?.assigned_at ? activeAssignment.assigned_at.toISOString() : null}
      />
    </div>
  );
}
