import { auth } from "@/auth";
import { hasModuleAccess } from "@/lib/auth-utils";
import { prisma } from "@/lib/db";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRightLeft,
  BarChart3,
  ClipboardCheck,
  DoorOpen,
  Map,
  Package,
  Plus,
  QrCode,
  Upload,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { equipmentAgeFromRecord } from "@/lib/equipment-age";
import {
  parseEquipmentListDir,
  parseEquipmentListSort,
  parseEquipmentListView,
  sortEquipmentRows,
} from "@/lib/equipment-list-sort";
import { EquipmentRequestsTab } from "./EquipmentRequestsTab";
import { EquipmentTableActions } from "./EquipmentTableActions";
import { EquipmentListClient } from "./EquipmentListClient";
import { formatEquipmentPrice } from "@/lib/equipment/format-price";
import {
  EQUIPMENT_ITEM_STATUS,
  isEquipmentAssignedStatus,
} from "@/lib/equipment-status";
import { canAdministerEquipment, canManageRegister, canSeeEquipmentRequests } from "@/lib/equipment/access";
import { buildLabelMissingWhere } from "@/lib/equipment/label-filters";
import type { Prisma } from "@prisma/client";
import { equipmentListPath, resolveOverviewScope, tilesOutsideNav, type OverviewTileIcon } from "./_components/overview-links";
import { equipmentStatusTone } from "./_components/status-tone";
import { Badge } from "./_components/ui/Badge";
import { ButtonLink } from "./_components/ui/Button";
import { Segmented } from "./_components/ui/Segmented";
import { Table, TBody, TD, TH, THead, TR } from "./_components/ui/Table";
import { Tabs } from "./_components/ui/Tabs";

const EQUIPMENT_LIST_TAKE = 2000;

const TILE_ICONS: Record<OverviewTileIcon, LucideIcon> = {
  rooms: DoorOpen,
  plan: Map,
  scan: QrCode,
  presun: ArrowRightLeft,
  inventura: ClipboardCheck,
  prirazeni: UserCheck,
  skladem: Package,
  reporty: BarChart3,
};

/** Vysvětlivka pod rychlým filtrem (text beze změny). */
function FilterHint({ children }: { children: ReactNode }) {
  return <p className="m-0 max-w-[60rem] text-[14px] leading-5 text-[var(--mj-ink-muted)]">{children}</p>;
}

export default async function EquipmentPage({
  searchParams,
}: {
  searchParams: Promise<{
    scope?: string;
    tab?: string;
    sort?: string;
    dir?: string;
    view?: string;
    unassigned?: string;
    no_holder?: string;
    label?: string;
  }>;
}) {
  const session = await auth();
  const userId = session?.user?.id ? parseInt(session.user.id, 10) : 0;
  // Plná evidence (seznam všeho, přidat, upravit): globální admin a Majetek = Editor/Admin.
  const registerManager = await canManageRegister(userId);
  const canAdminEquipment = await canAdministerEquipment(userId);
  const equipmentRead = await hasModuleAccess(userId, "equipment", "read");
  const params = await searchParams;
  const scope = resolveOverviewScope(params.scope, registerManager);
  const tab = params.tab ?? "equipment";
  const sort = parseEquipmentListSort(params.sort);
  const dir = parseEquipmentListDir(params.dir, sort);
  const view = parseEquipmentListView(params.view);
  const unassigned = params.unassigned === "1";
  const noHolder = params.no_holder === "1";
  const labelMissing = params.label === "missing";

  type EquipmentRow = {
    id: number;
    name: string;
    brand: string | null;
    model: string | null;
    serial_number: string | null;
    status: string | null;
    quantity?: number | null;
    purchase_date: Date | null;
    purchase_price: unknown;
    created_at: Date;
    equipment_categories?: {
      name: string;
      users_responsible?: { first_name: string; last_name: string } | null;
    };
    assignment_id?: number | null;
    assigned_to_name?: string | null;
    assigned_to_user_id?: number | null;
    asset_tag?: string | null;
    location?: string | null;
  };
  let equipment: EquipmentRow[] = [];

  if (registerManager && scope === "all") {
    const listWhere: Prisma.equipment_itemsWhereInput = {};
    if (unassigned) listWhere.room_id = null;
    if (noHolder) {
      listWhere.status = EQUIPMENT_ITEM_STATUS.SKLADEM;
      listWhere.equipment_assignments = { none: { returned_at: null } };
    }
    if (labelMissing) listWhere.AND = [buildLabelMissingWhere()];
    const rows = await prisma.equipment_items.findMany({
      take: EQUIPMENT_LIST_TAKE,
      where: Object.keys(listWhere).length ? listWhere : undefined,
      orderBy: { id: "desc" },
      include: {
        equipment_categories: {
          select: {
            name: true,
            users_responsible: { select: { first_name: true, last_name: true } },
          },
        },
        equipment_assignments: {
          where: { returned_at: null },
          orderBy: { assigned_at: "desc" },
          take: 1,
          select: {
            id: true,
            user_id: true,
            users_equipment_assignments_user_idTousers: {
              select: { first_name: true, last_name: true },
            },
          },
        },
      },
    });
    equipment = rows.map((r) => {
      const a = r.equipment_assignments[0];
      const u = a?.users_equipment_assignments_user_idTousers;
      const assigned_to_name = u ? `${u.last_name} ${u.first_name}`.trim() : null;
      const { equipment_assignments: _, ...item } = r;
      return {
        ...item,
        assignment_id: a?.id ?? null,
        assigned_to_name,
        assigned_to_user_id: a?.user_id ?? null,
      };
    });
    equipment = sortEquipmentRows(equipment, sort, dir);
  } else {
    const assignments = await prisma.equipment_assignments.findMany({
      where: { user_id: userId, returned_at: null },
      include: {
        equipment_items: {
          include: {
            equipment_categories: {
              select: {
                name: true,
                users_responsible: { select: { first_name: true, last_name: true } },
              },
            },
          },
        },
        users_equipment_assignments_user_idTousers: {
          select: { first_name: true, last_name: true },
        },
      },
      orderBy: { assigned_at: "desc" },
    });
    equipment = assignments.map((a) => {
      const u = a.users_equipment_assignments_user_idTousers;
      const assigned_to_name = u ? `${u.last_name} ${u.first_name}`.trim() : null;
      return {
        ...a.equipment_items,
        assignment_id: a.id,
        assigned_to_name,
        assigned_to_user_id: a.user_id,
      };
    });
  }

  const formatDate = (d: Date | null) =>
    d ? new Date(d).toLocaleDateString("cs-CZ") : "-";

  /** Záložky Vybavení/Požadavky zachovají rozsah; „mine“ výslovně, jinak by správce skončil v celé evidenci. */
  const scopeAll = scope;
  const onRequestsTab = tab === "requests";
  const showAdminList = registerManager && scope === "all";

  const adminListRows = showAdminList
    ? equipment.map((e) => {
        const age = equipmentAgeFromRecord(e.purchase_date, e.created_at);
        return {
          id: e.id,
          name: e.name,
          brandModel: [e.brand, e.model].filter(Boolean).join(" / "),
          serialNumber: e.serial_number,
          assetTag: e.asset_tag ?? null,
          location: e.location ?? null,
          categoryName: e.equipment_categories?.name ?? null,
          responsibleName: e.equipment_categories?.users_responsible
            ? `${e.equipment_categories.users_responsible.last_name} ${e.equipment_categories.users_responsible.first_name}`.trim()
            : null,
          status: e.status,
          quantity: e.quantity ?? 1,
          assignedToName: e.assigned_to_name ?? null,
          assignedToUserId: e.assigned_to_user_id ?? null,
          assignmentId: e.assignment_id ?? null,
          purchaseDate: e.purchase_date?.toISOString() ?? null,
          purchasePrice:
            e.purchase_price != null && !Number.isNaN(Number(e.purchase_price))
              ? Number(e.purchase_price)
              : null,
          ageText: age.text,
          ageFromRecord: age.source === "record",
        };
      })
    : [];

  // R33: dlaždice z artboardu Main zmizely, cíle jsou v navigaci modulu. Zůstává jen ta, kterou
  // navigace pro dané oprávnění neukazuje (Skladem pro správce evidence bez práv administrátora).
  // Oprávnění jako v layout.tsx (navigace modulu), aby porovnání s navigací sedělo i při budoucí změně.
  const fallbackTiles =
    tab === "equipment" && equipmentRead
      ? tilesOutsideNav({
          registerManager,
          canAdmin: canAdminEquipment,
          canSeeRequests: userId > 0 ? await canSeeEquipmentRequests(userId) : false,
        })
      : [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">Majetek</h1>
          <p className="m-0 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">
            {tab === "requests" ? "Požadavky na techniku" : "Evidence vybavení"}
          </p>
        </div>
        {registerManager && tab === "equipment" ? (
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink
              href={equipmentListPath({
                tab: onRequestsTab ? "requests" : undefined,
                scope: scope === "all" ? "mine" : "all",
                unassigned: scope === "all" ? unassigned : false,
                noHolder: scope === "all" ? noHolder : false,
              })}
            >
              {scope === "all" ? "Moje vybavení" : "Všechno vybavení"}
            </ButtonLink>
            {canAdminEquipment ? (
              <ButtonLink href="/equipment/import">
                <Upload className="h-4 w-4" aria-hidden />
                Import Excel
              </ButtonLink>
            ) : null}
            <ButtonLink href="/equipment/add" variant="primary">
              <Plus className="h-4 w-4" aria-hidden />
              Přidat vybavení
            </ButtonLink>
          </div>
        ) : null}
      </div>

      {fallbackTiles.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fallbackTiles.map(({ href, icon, label, hint }) => {
            const Icon = TILE_ICONS[icon];
            return (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-3 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-4 text-[var(--mj-ink)] no-underline hover:bg-[var(--mj-surface-sunken)]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--mj-radius-md)] bg-[var(--mj-surface-sunken)]">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-[14px] leading-5 font-bold">{label}</span>
                  <span className="block text-[12px] leading-4 text-[var(--mj-ink-muted)]">{hint}</span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {equipmentRead || (showAdminList && tab !== "requests") ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {equipmentRead ? (
            <Tabs
              ariaLabel="Záložky přehledu"
              linkCurrent="true"
              items={[
                {
                  href: equipmentListPath({
                    scope: scopeAll,
                    sort: params.sort,
                    dir: params.dir,
                    view: params.view,
                    unassigned,
                    noHolder,
                  }),
                  label: "Vybavení",
                  active: tab === "equipment",
                },
                {
                  // Odkaz beze změny: na záložce Požadavky vede zpět na Vybavení (jako před redesignem).
                  href: equipmentListPath({
                    tab: onRequestsTab ? undefined : "requests",
                    scope: scopeAll,
                    sort: params.sort,
                    dir: params.dir,
                    view: params.view,
                    unassigned,
                    noHolder,
                  }),
                  label: "Požadavky",
                  active: tab === "requests",
                },
              ]}
            />
          ) : (
            <span />
          )}
          {showAdminList && tab !== "requests" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                ariaLabel="Rychlý filtr"
                items={[
                  {
                    href: equipmentListPath({ scope: "all", sort: params.sort, dir: params.dir, view: params.view }),
                    label: "Vše",
                    active: !unassigned && !noHolder && !labelMissing,
                  },
                  {
                    href: equipmentListPath({
                      scope: "all",
                      sort: params.sort,
                      dir: params.dir,
                      view: params.view,
                      noHolder: true,
                    }),
                    label: "Nepřiřazené",
                    active: noHolder,
                  },
                  {
                    href: equipmentListPath({
                      scope: "all",
                      sort: params.sort,
                      dir: params.dir,
                      view: params.view,
                      unassigned: true,
                    }),
                    label: "Bez místnosti",
                    active: unassigned,
                  },
                  {
                    href: equipmentListPath({
                      scope: "all",
                      sort: params.sort,
                      dir: params.dir,
                      view: params.view,
                      labelMissing: true,
                    }),
                    label: "Bez štítku",
                    active: labelMissing,
                  },
                ]}
              />
              {unassigned ? (
                <ButtonLink href="/equipment/scan" size="sm">
                  <QrCode className="h-4 w-4" aria-hidden />
                  Spárovat s místností (sken)
                </ButtonLink>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "requests" ? (
        <EquipmentRequestsTab />
      ) : showAdminList ? (
        <>
          {noHolder ? (
            <FilterHint>
              Položky skladem bez držitele. Vyberte je v tabulce a přiřaďte uživateli (hromadně nebo
              jednotlivě).
            </FilterHint>
          ) : null}
          {labelMissing ? (
            <FilterHint>
              Položky, jejichž štítek ještě nikdo nepotvrdil jako vytištěný (skupiny bez štítků se nepočítají). Vyberte
              je a dejte Tisk štítků — PDF se seřadí po místnostech.
            </FilterHint>
          ) : null}
          {unassigned ? (
            <FilterHint>
              Položky bez místnosti. Vyberte je v tabulce a umístěte, přiřaďte držiteli, nebo
              naskenujte nejdřív QR místnosti a potom QR majetku.
            </FilterHint>
          ) : null}
          <EquipmentListClient
            rows={adminListRows}
            sort={sort}
            dir={dir}
            view={view}
            unassigned={unassigned}
            noHolder={noHolder}
            canEdit={registerManager}
            canAssign={registerManager}
          />
        </>
      ) : (
        <Table dense aria-label="Moje vybavení">
          <THead>
            <TR>
              <TH className="w-[24%] min-w-[14rem]">Název</TH>
              <TH className="min-w-[9rem]">Značka / Model</TH>
              <TH>Sériové č.</TH>
              <TH>Kategorie</TH>
              <TH>Zodpovědná osoba</TH>
              <TH>Status</TH>
              <TH numeric>Nákup</TH>
              <TH numeric>Cena</TH>
              <TH>Stáří</TH>
              <TH className="text-right">Akce</TH>
            </TR>
          </THead>
          <TBody>
            {equipment.length === 0 ? (
              <TR>
                <TD colSpan={10} className="py-8 text-center text-[var(--mj-ink-muted)]">
                  Žádné vybavení
                </TD>
              </TR>
            ) : (
              (equipment as EquipmentRow[]).map((e) => {
                const age = equipmentAgeFromRecord(e.purchase_date, e.created_at);
                return (
                  <TR key={e.id}>
                    <TD truncate className="font-bold">
                      {e.name}
                    </TD>
                    <TD truncate>{[e.brand, e.model].filter(Boolean).join(" / ") || "-"}</TD>
                    <TD className="font-mono text-[13px] whitespace-nowrap">{e.serial_number ?? "-"}</TD>
                    <TD>{e.equipment_categories?.name ?? "-"}</TD>
                    <TD>
                      {e.equipment_categories?.users_responsible
                        ? `${e.equipment_categories.users_responsible.last_name} ${e.equipment_categories.users_responsible.first_name}`.trim()
                        : "—"}
                    </TD>
                    <TD>
                      <div className="flex flex-col items-start gap-0.5">
                        <Badge tone={equipmentStatusTone(e.status)}>{e.status ?? "-"}</Badge>
                        {scope === "all" && (e.assigned_to_name || isEquipmentAssignedStatus(e.status)) ? (
                          <span className="max-w-[14rem] text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                            Uživatel: <span className="text-[var(--mj-ink)]">{e.assigned_to_name ?? "—"}</span>
                          </span>
                        ) : null}
                      </div>
                    </TD>
                    <TD numeric className="whitespace-nowrap">
                      {formatDate(e.purchase_date)}
                    </TD>
                    <TD numeric className="font-bold whitespace-nowrap">
                      {formatEquipmentPrice(e.purchase_price)}
                    </TD>
                    <TD>
                      <div className="flex flex-col gap-0.5">
                        <span className="whitespace-nowrap">{age.text}</span>
                        {age.source === "record" ? (
                          <span className="text-[12px] leading-4 text-[var(--mj-ink-muted)]">od zápisu (chybí nákup)</span>
                        ) : null}
                      </div>
                    </TD>
                    <TD>
                      <EquipmentTableActions
                        equipmentId={e.id}
                        assignmentId={e.assignment_id ?? null}
                        canEdit={registerManager}
                        canAssign={registerManager && scope === "all"}
                      />
                    </TD>
                  </TR>
                );
              })
            )}
          </TBody>
        </Table>
      )}
    </div>
  );
}
