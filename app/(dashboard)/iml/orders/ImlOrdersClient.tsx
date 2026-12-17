"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Eye,
  Lock,
  Pencil,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import { ImlVariableExportModal } from "./ImlVariableExportModal";
import { ImlOrderTemplateExportButton } from "./ImlOrderTemplateExportButton";
import { useListFilters } from "@/lib/navigation/use-list-filters";
import { withReturnTo } from "@/lib/navigation/return-to";
import {
  IML_ORDER_DOCUMENT_KINDS,
  IML_ORDER_STATUSES,
  IML_ORDER_STATUS_ARCHIVE,
  IML_ORDER_STATUS_EXPORTED,
  imlOrderDocumentKindLabel,
  imlOrderStatusLabel,
  isImlOrderReleased,
  normalizeImlOrderStatus,
} from "@/lib/iml-constants";
import {
  isOrderListSortKey,
  type OrderListSortDir,
  type OrderListSortKey,
} from "@/lib/iml/order-list-query";
import {
  type OrderListColumnId,
  type OrderListColumnMeta,
} from "@/lib/iml/order-list-columns";
import { useOrderListColumns } from "@/lib/iml/use-order-list-columns";
import { OrderListColumnPicker } from "./_components/OrderListColumnPicker";

const ORDER_COLUMN_SORT_KEYS: Partial<Record<OrderListColumnId, OrderListSortKey>> = {
  order_number: "order_number",
  job_number: "job_number",
  customer: "customer",
  order_date: "order_date",
  expected_ship_date: "expected_ship_date",
  status: "status",
  total: "total",
};

const PER_PAGE_STORAGE_KEY = "iml-orders-per-page";

const ORDER_LIST_FILTER_DEFAULTS = {
  customer_id: "",
  status: "",
  document_kind: "",
  archive: "",
  search: "",
  sort: "",
  dir: "",
  page: "1",
  per_page: "",
};

type PerPageOption = "25" | "50" | "100";

function parseStoredPerPage(value: string | null): PerPageOption {
  if (value === "50" || value === "100") return value;
  return "25";
}

type ListMeta = {
  total_qty: number;
  pantone_codes: string[];
  pantone_summary: string;
  product_summary: string;
  primary_product_id: number | null;
  has_image: boolean;
};

type Order = {
  id: number;
  order_number: string;
  job_number: string | null;
  order_date: string;
  expected_ship_date: string | null;
  status: string;
  document_kind?: string | null;
  total: number | null;
  archived_at?: string | null;
  custom_data?: { source?: string } | null;
  iml_customers?: { id: number; name: string } | null;
  users_created_by?: {
    id: number;
    first_name: string;
    last_name: string;
  } | null;
  list_meta?: ListMeta;
};

type Customer = { id: number; name: string };

type Props = { canWrite: boolean; canRead?: boolean };

const MAX_NAME = 28;

function shortCustomerName(name: string | null | undefined): string {
  const n = (name ?? "").trim();
  if (n.length <= MAX_NAME) return n || "—";
  return `${n.slice(0, MAX_NAME - 1)}…`;
}

function isSelectableForExport(status: string): boolean {
  return status !== IML_ORDER_STATUS_EXPORTED;
}

function OrderSortHeader({
  label,
  column,
  sort,
  dir,
  onCycle,
  align = "left",
}: {
  label: string;
  column: OrderListSortKey;
  sort: string;
  dir: string;
  onCycle: (column: OrderListSortKey) => void;
  align?: "left" | "right";
}) {
  const active = sort === column && (dir === "asc" || dir === "desc");
  const sortDir = (active ? dir : "") as OrderListSortDir | "";
  const Icon =
    sortDir === "asc" ? ArrowUp : sortDir === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <th
      className={`px-3 py-3 text-xs font-semibold text-gray-700 ${
        align === "right" ? "text-right" : "text-left"
      }`}
    >
      <button
        type="button"
        onClick={() => onCycle(column)}
        className={`inline-flex items-center gap-1 hover:text-red-700 ${
          active ? "text-red-700" : "text-gray-700"
        } ${align === "right" ? "flex-row-reverse" : ""}`}
        title={
          sortDir === "asc"
            ? "Seřazeno vzestupně — klik pro sestupně"
            : sortDir === "desc"
              ? "Seřazeno sestupně — klik pro výchozí"
              : "Kliknutím seřadit"
        }
      >
        {label}
        <Icon
          className={`h-3.5 w-3.5 ${active ? "text-red-700" : "text-gray-400"}`}
          aria-hidden
        />
      </button>
    </th>
  );
}

export function ImlOrdersClient({ canWrite, canRead = true }: Props) {
  const { filters, setFilter, setFilters, listHref } = useListFilters({
    defaults: ORDER_LIST_FILTER_DEFAULTS,
    resetPageOnChange: [
      "customer_id",
      "status",
      "document_kind",
      "archive",
      "search",
      "sort",
      "dir",
      "per_page",
    ],
  });
  const {
    visibleColumnIds,
    visibleColumns,
    toggleColumn,
    resetToDefaults,
  } = useOrderListColumns();

  const filterCustomer = filters.customer_id;
  const filterStatus = filters.status;
  const filterDocumentKind = filters.document_kind;
  const filterArchive = filters.archive;
  const search = filters.search;
  const filterSort = filters.sort;
  const filterDir = filters.dir;
  const page = parseInt(filters.page || "1", 10) || 1;
  const perPage = (filters.per_page || "25") as PerPageOption;

  const [searchInput, setSearchInput] = useState(search);
  const searchFocusedRef = useRef(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [perPageBootstrapped, setPerPageBootstrapped] = useState(false);
  const [bulkExportOpen, setBulkExportOpen] = useState(false);
  const [singleExport, setSingleExport] = useState<{ id: number; order_number: string } | null>(
    null
  );
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [statusSavingId, setStatusSavingId] = useState<number | null>(null);
  const [canUnlockReleased, setCanUnlockReleased] = useState(false);

  useEffect(() => {
    fetch("/api/iml/capabilities")
      .then((r) => r.json())
      .then((d) => setCanUnlockReleased(!!d.unlock_released_orders))
      .catch(() => setCanUnlockReleased(false));
  }, []);

  useEffect(() => {
    if (searchFocusedRef.current) return;
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    if (searchInput === search) return;
    const t = setTimeout(() => setFilter("search", searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput, search, setFilter]);

  useEffect(() => {
    if (perPageBootstrapped || filters.per_page) {
      setPerPageBootstrapped(true);
      return;
    }
    try {
      const stored = parseStoredPerPage(localStorage.getItem(PER_PAGE_STORAGE_KEY));
      if (stored !== "25") {
        setFilters({ per_page: stored });
      }
    } catch {
      /* ignore */
    }
    setPerPageBootstrapped(true);
  }, [perPageBootstrapped, filters.per_page, setFilters]);

  const handlePerPageChange = useCallback(
    (value: PerPageOption) => {
      try {
        localStorage.setItem(PER_PAGE_STORAGE_KEY, value);
      } catch {
        /* ignore */
      }
      setFilters({ per_page: value === "25" ? "" : value, page: "1" });
    },
    [setFilters]
  );

  const cycleSort = useCallback(
    (columnId: OrderListSortKey) => {
      if (!isOrderListSortKey(columnId)) return;
      if (filterSort !== columnId) {
        setFilters({ sort: columnId, dir: "asc", page: "1" });
        return;
      }
      if (filterDir === "asc") {
        setFilters({ sort: columnId, dir: "desc", page: "1" });
        return;
      }
      if (filterDir === "desc") {
        setFilters({ sort: "", dir: "", page: "1" });
        return;
      }
      setFilters({ sort: columnId, dir: "asc", page: "1" });
    },
    [filterSort, filterDir, setFilters]
  );

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filterCustomer) params.set("customer_id", filterCustomer);
    if (filterStatus) params.set("status", filterStatus);
    if (filterDocumentKind) params.set("document_kind", filterDocumentKind);
    if (filterArchive) params.set("archive", filterArchive);
    if (search) params.set("search", search);
    if (filterSort) params.set("sort", filterSort);
    if (filterDir) params.set("dir", filterDir);
    params.set("page", String(page));
    params.set("per_page", perPage);
    const res = await fetch(`/api/iml/orders?${params}`);
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
      setTotal(typeof data.total === "number" ? data.total : 0);
      setTotalPages(typeof data.totalPages === "number" ? data.totalPages : 1);
    }
    setLoading(false);
  }, [
    filterCustomer,
    filterStatus,
    filterDocumentKind,
    filterArchive,
    search,
    filterSort,
    filterDir,
    page,
    perPage,
  ]);

  useEffect(() => {
    fetch("/api/iml/customers")
      .then((r) => r.json())
      .then((d) => setCustomers(d.customers ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!perPageBootstrapped) return;
    const t = setTimeout(() => void fetchOrders(), 300);
    return () => clearTimeout(t);
  }, [fetchOrders, perPageBootstrapped]);

  const selectableOrders = useMemo(
    () => orders.filter((o) => isSelectableForExport(o.status)),
    [orders]
  );

  const allSelectableChecked =
    selectableOrders.length > 0 && selectableOrders.every((o) => selectedIds.has(o.id));

  const toggleSelectAll = () => {
    if (allSelectableChecked) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableOrders.map((o) => o.id)));
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExported = () => {
    setSelectedIds(new Set());
    void fetchOrders();
  };

  const handleStatusChange = async (orderId: number, newStatus: string) => {
    const prev = orders.find((o) => o.id === orderId)?.status;
    if (!prev || prev === newStatus) return;

    setOrders((list) =>
      list.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    setStatusSavingId(orderId);
    try {
      const res = await fetch(`/api/iml/orders/${orderId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        setOrders((list) =>
          list.map((o) => (o.id === orderId ? { ...o, status: prev } : o))
        );
        const data = await res.json().catch(() => ({}));
        alert(data.error ?? "Změna stavu selhala");
      } else if (
        newStatus === IML_ORDER_STATUS_ARCHIVE ||
        normalizeImlOrderStatus(prev) === IML_ORDER_STATUS_ARCHIVE
      ) {
        void fetchOrders();
      }
    } finally {
      setStatusSavingId(null);
    }
  };

  const handleRestore = async (orderId: number) => {
    setStatusSavingId(orderId);
    try {
      const res = await fetch(`/api/iml/orders/${orderId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore_from_archive: true }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error ?? "Obnovení z archívu selhalo");
        return;
      }
      void fetchOrders();
    } finally {
      setStatusSavingId(null);
    }
  };

  const creatorName = (o: Order) => {
    const u = o.users_created_by;
    if (!u) return "—";
    return `${u.first_name} ${u.last_name}`.trim() || "—";
  };

  const handleDelete = async (id: number, orderNumber: string) => {
    if (!confirm(`Opravdu smazat objednávku "${orderNumber}"?`)) return;
    const res = await fetch(`/api/iml/orders/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      void fetchOrders();
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error ?? "Chyba při mazání");
    }
  };

  const selectedOrderIds = useMemo(() => Array.from(selectedIds), [selectedIds]);
  const colCount = visibleColumns.length + 1;

  const renderHeaderCell = (col: OrderListColumnMeta) => {
    const sortKey = ORDER_COLUMN_SORT_KEYS[col.id];
    if (sortKey) {
      return (
        <OrderSortHeader
          key={col.id}
          label={col.label}
          column={sortKey}
          sort={filterSort}
          dir={filterDir}
          onCycle={cycleSort}
          align={col.align === "right" ? "right" : "left"}
        />
      );
    }
    if (col.id === "preview") {
      return (
        <th
          key={col.id}
          className="w-14 px-2 py-3 text-left text-xs font-semibold text-gray-700"
        >
          {col.label}
        </th>
      );
    }
    if (col.id === "actions") {
      return (
        <th
          key={col.id}
          className="min-w-[200px] px-3 py-3 text-right text-xs font-semibold text-gray-700"
        >
          {col.label}
        </th>
      );
    }
    return (
      <th
        key={col.id}
        className={`px-3 py-3 text-xs font-semibold text-gray-700 ${
          col.align === "right" ? "text-right" : "text-left"
        } ${col.id === "product" || col.id === "pantone" ? "max-w-[180px]" : ""}`}
      >
        {col.label}
      </th>
    );
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-200 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (searchInput !== search) setFilter("search", searchInput);
            else void fetchOrders();
          }}
          className="flex flex-wrap gap-3"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              placeholder="Hledat číslo / zakázku / zákazníka…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onFocus={() => {
                searchFocusedRef.current = true;
              }}
              onBlur={() => {
                searchFocusedRef.current = false;
                if (searchInput !== search) setFilter("search", searchInput);
              }}
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={filterCustomer}
            onChange={(e) => setFilter("customer_id", e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">Všichni zákazníci</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilter("status", e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">Všechny stavy</option>
            {IML_ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {imlOrderStatusLabel(s)}
              </option>
            ))}
          </select>
          <select
            value={filterDocumentKind}
            onChange={(e) => setFilter("document_kind", e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">N + A</option>
            {IML_ORDER_DOCUMENT_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          <select
            value={filterArchive}
            onChange={(e) => setFilter("archive", e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">Bez archívu</option>
            <option value="1">Jen archív</option>
          </select>
          <button
            type="submit"
            className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
          >
            Hledat
          </button>
          {canRead && (
            <>
              <button
                type="button"
                onClick={() => setBulkExportOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                <Download className="h-4 w-4" />
                Export
              </button>
              <ImlOrderTemplateExportButton
                orderIds={selectedOrderIds.length ? selectedOrderIds : undefined}
                label={
                  selectedOrderIds.length
                    ? `Export vybraných (${selectedOrderIds.length})`
                    : "Export šablonou"
                }
                onExported={handleExported}
              />
            </>
          )}
          <OrderListColumnPicker
            visibleColumnIds={visibleColumnIds}
            onToggle={toggleColumn}
            onReset={resetToDefaults}
          />
        </form>
      </div>
      {canRead && (
        <>
          <ImlVariableExportModal
            open={bulkExportOpen}
            onClose={() => setBulkExportOpen(false)}
            mode="bulk"
            initialCustomerId={filterCustomer}
            initialStatus={filterStatus}
          />
          <ImlVariableExportModal
            open={!!singleExport}
            onClose={() => setSingleExport(null)}
            mode="single"
            singleOrder={singleExport}
            initialCustomerId=""
            initialStatus=""
          />
        </>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px]">
          <thead className="border-b border-gray-200 bg-gray-50">
            <tr>
              <th className="w-10 px-2 py-3 text-center">
                {canRead && (
                  <input
                    type="checkbox"
                    checked={allSelectableChecked}
                    onChange={toggleSelectAll}
                    disabled={selectableOrders.length === 0}
                    title="Vybrat vše k exportu"
                    aria-label="Vybrat vše k exportu"
                  />
                )}
              </th>
              {visibleColumns.map((col) => renderHeaderCell(col))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-8 text-center text-gray-500">
                  Načítání…
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-8 text-center text-gray-500">
                  Žádné objednávky
                </td>
              </tr>
            ) : (
              orders.map((o) => {
                const meta = o.list_meta;
                const cust = o.iml_customers?.name ?? "";
                const pid = meta?.primary_product_id;
                const selectable = isSelectableForExport(o.status);
                const locked = isImlOrderReleased(o.status);
                const statusEditable =
                  canWrite && (!locked || canUnlockReleased);

                const renderDataCell = (col: OrderListColumnMeta) => {
                  switch (col.id) {
                    case "preview":
                      return (
                        <td key={col.id} className="px-2 py-2 align-middle">
                          {pid && meta?.has_image ? (
                            <img
                              src={`/api/iml/products/${pid}/image`}
                              alt=""
                              className="h-10 w-10 rounded border border-gray-200 object-cover"
                            />
                          ) : (
                            <div
                              className="flex h-10 w-10 items-center justify-center rounded border border-dashed border-gray-200 bg-gray-50 text-[10px] text-gray-400"
                              title="Bez obrázku produktu"
                            >
                              —
                            </div>
                          )}
                        </td>
                      );
                    case "order_number":
                      return (
                        <td
                          key={col.id}
                          className="px-3 py-2 align-middle font-mono text-sm"
                        >
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            {locked ? (
                              <span title="Zamčeno — uvolněno do výroby">
                                <Lock
                                  className="h-3.5 w-3.5 shrink-0 text-amber-700"
                                  aria-label="Zamčeno"
                                />
                              </span>
                            ) : null}
                            {o.order_number}
                            {o.custom_data?.source === "eshop" ? (
                              <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-sans font-semibold uppercase tracking-wide text-red-700">
                                E-shop
                              </span>
                            ) : null}
                          </span>
                        </td>
                      );
                    case "job_number":
                      return (
                        <td
                          key={col.id}
                          className="px-3 py-2 align-middle font-mono text-sm text-gray-700"
                        >
                          {o.job_number?.trim() || "—"}
                        </td>
                      );
                    case "customer":
                      return (
                        <td
                          key={col.id}
                          className="max-w-[200px] truncate px-3 py-2 align-middle text-sm"
                          title={cust || undefined}
                        >
                          {shortCustomerName(cust)}
                        </td>
                      );
                    case "order_date":
                      return (
                        <td
                          key={col.id}
                          className="whitespace-nowrap px-3 py-2 align-middle text-sm"
                        >
                          {new Date(o.order_date).toLocaleDateString("cs-CZ")}
                        </td>
                      );
                    case "expected_ship_date":
                      return (
                        <td
                          key={col.id}
                          className="whitespace-nowrap px-3 py-2 align-middle text-sm"
                        >
                          {o.expected_ship_date
                            ? new Date(o.expected_ship_date).toLocaleDateString("cs-CZ")
                            : "—"}
                        </td>
                      );
                    case "status":
                      return (
                        <td key={col.id} className="px-3 py-2 align-middle">
                          {statusEditable ? (
                            <select
                              value={
                                IML_ORDER_STATUSES.includes(
                                  o.status as (typeof IML_ORDER_STATUSES)[number]
                                )
                                  ? o.status
                                  : normalizeImlOrderStatus(o.status)
                              }
                              disabled={statusSavingId === o.id}
                              onChange={(e) =>
                                void handleStatusChange(o.id, e.target.value)
                              }
                              title={
                                locked
                                  ? "Zamčeno — změna stavu odemkne objednávku"
                                  : undefined
                              }
                              className="max-w-[160px] rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                            >
                              {IML_ORDER_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {imlOrderStatusLabel(s)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`rounded px-2 py-0.5 text-xs ${
                                locked
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-gray-100"
                              }`}
                              title={
                                locked
                                  ? "Zamčeno — uvolněno do výroby"
                                  : undefined
                              }
                            >
                              {imlOrderStatusLabel(o.status)}
                            </span>
                          )}
                        </td>
                      );
                    case "document_kind":
                      return (
                        <td
                          key={col.id}
                          className="whitespace-nowrap px-3 py-2 align-middle text-xs text-gray-700"
                        >
                          {imlOrderDocumentKindLabel(o.document_kind)}
                        </td>
                      );
                    case "created_by":
                      return (
                        <td
                          key={col.id}
                          className="max-w-[140px] truncate px-3 py-2 align-middle text-xs text-gray-700"
                          title={creatorName(o)}
                        >
                          {creatorName(o)}
                        </td>
                      );
                    case "qty":
                      return (
                        <td
                          key={col.id}
                          className="whitespace-nowrap px-3 py-2 text-right align-middle text-sm tabular-nums"
                        >
                          {meta?.total_qty ?? "—"}
                        </td>
                      );
                    case "product":
                      return (
                        <td
                          key={col.id}
                          className="max-w-[140px] truncate px-3 py-2 align-middle text-xs text-gray-800"
                          title={meta?.product_summary}
                        >
                          {meta?.product_summary ?? "—"}
                        </td>
                      );
                    case "pantone":
                      return (
                        <td
                          key={col.id}
                          className="max-w-[180px] truncate px-3 py-2 align-middle text-xs text-gray-800"
                          title={
                            meta?.pantone_codes?.length
                              ? meta.pantone_codes.join(", ")
                              : undefined
                          }
                        >
                          {meta?.pantone_summary ?? "—"}
                        </td>
                      );
                    case "total":
                      return (
                        <td
                          key={col.id}
                          className="whitespace-nowrap px-3 py-2 text-right align-middle text-sm"
                        >
                          {o.total != null ? `${Number(o.total)} Kč` : "-"}
                        </td>
                      );
                    case "actions":
                      return (
                        <td key={col.id} className="px-2 py-2 text-right align-middle">
                          <div className="flex flex-wrap justify-end gap-0.5">
                            <Link
                              href={withReturnTo(`/iml/orders/${o.id}`, listHref)}
                              className="rounded p-2 text-gray-600 hover:bg-gray-100"
                              title="Detail"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            {canRead && (
                              <>
                                <Link
                                  href={`/iml/orders/${o.id}/print`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="rounded p-2 text-gray-600 hover:bg-gray-100"
                                  title="Tisk"
                                >
                                  <Printer className="h-4 w-4" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSingleExport({
                                      id: o.id,
                                      order_number: o.order_number,
                                    })
                                  }
                                  className="rounded p-2 text-gray-600 hover:bg-gray-100"
                                  title="Export…"
                                >
                                  <Download className="h-4 w-4" />
                                </button>
                                <ImlOrderTemplateExportButton
                                  orderIds={[o.id]}
                                  variant="menu"
                                  label="Export šablonou"
                                  onExported={handleExported}
                                />
                              </>
                            )}
                            {canWrite && !locked && (
                              <>
                                {(o.status === IML_ORDER_STATUS_ARCHIVE ||
                                  normalizeImlOrderStatus(o.status) ===
                                    IML_ORDER_STATUS_ARCHIVE) && (
                                  <button
                                    type="button"
                                    disabled={statusSavingId === o.id}
                                    onClick={() => void handleRestore(o.id)}
                                    className="rounded px-2 py-1 text-xs text-amber-800 hover:bg-amber-50"
                                    title="Vrátit z archívu"
                                  >
                                    Obnovit
                                  </button>
                                )}
                                <Link
                                  href={withReturnTo(
                                    `/iml/orders/${o.id}/edit`,
                                    listHref
                                  )}
                                  className="rounded p-2 text-gray-600 hover:bg-gray-100"
                                  title="Upravit"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(o.id, o.order_number)}
                                  className="rounded p-2 text-red-600 hover:bg-red-50"
                                  title="Smazat"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      );
                    default:
                      return null;
                  }
                };

                return (
                  <tr
                    key={o.id}
                    className={`border-b border-gray-100 ${
                      locked
                        ? "bg-amber-50/80 hover:bg-amber-50"
                        : "hover:bg-gray-50"
                    }`}
                  >
                    <td className="px-2 py-2 text-center align-middle">
                      {canRead && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(o.id)}
                          disabled={!selectable}
                          onChange={() => toggleSelect(o.id)}
                          title={
                            selectable
                              ? "Vybrat k exportu"
                              : "Objednávka je již exportovaná"
                          }
                          aria-label={`Vybrat objednávku ${o.order_number}`}
                        />
                      )}
                    </td>
                    {visibleColumns.map((col) => renderDataCell(col))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {!loading && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-gray-600">
            Na stránku
            <select
              value={perPage}
              onChange={(e) => handlePerPageChange(e.target.value as PerPageOption)}
              className="rounded border border-gray-300 px-2 py-1 text-sm"
            >
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </label>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setFilter("page", String(Math.max(1, page - 1)))}
              disabled={page <= 1}
              className="rounded border px-3 py-1 text-sm hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50"
            >
              Předchozí
            </button>
            <span className="text-sm text-gray-600">
              Stránka {page} / {totalPages} ({total} objednávek)
            </span>
            <button
              type="button"
              onClick={() => setFilter("page", String(Math.min(totalPages, page + 1)))}
              disabled={totalPages <= 1 || page >= totalPages}
              className="rounded border px-3 py-1 text-sm hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50"
            >
              Další
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
