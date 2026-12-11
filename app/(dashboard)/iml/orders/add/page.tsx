"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";
import { CustomFieldsFormSection } from "../../_components/CustomFieldsFormSection";
import {
  OrderBulkAssignFoilBar,
  formatProductFoilLabel,
} from "../_components/OrderBulkAssignFoilBar";
import { OrderBulkPricingBar } from "../_components/OrderBulkPricingBar";
import { filterProductsByQuery } from "@/lib/iml-product-search";
import { CONFIRM_WITHOUT_JOB_NUMBER_MESSAGE } from "@/lib/iml/order-job-number";
import {
  IML_ORDER_DOCUMENT_KINDS,
  IML_ORDER_STATUSES,
  imlOrderStatusLabel,
} from "@/lib/iml-constants";

const EMPTY_PICKER = { product_id: "", quantity: "0", unit_price: "" };

type Customer = { id: number; name: string };
type Product = {
  id: number;
  ig_code: string | null;
  ig_short_name: string | null;
  client_code: string | null;
  client_name: string | null;
  stock_quantity: number | null;
  item_status: string | null;
  foil_material_id?: number | null;
  foil_type?: string | null;
  shape_id?: number | null;
  label_shape_code?: string | null;
};
type Address = { id: number; label: string | null; city: string | null; is_default?: boolean };
type SelectedOrderItem = {
  product_id: number;
  quantity: string;
  unit_price: string;
};

export default function ImlOrderAddPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [supervisor, setSupervisor] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [supervisorAck, setSupervisorAck] = useState(false);
  const [showSupervisorModal, setShowSupervisorModal] = useState(false);
  const [itemAddedMessage, setItemAddedMessage] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [checkedProductIds, setCheckedProductIds] = useState<Set<number>>(new Set());

  const [form, setForm] = useState({
    customer_id: "",
    shipping_address_id: "",
    job_number: "",
    order_number: "",
    document_kind: "zakazka",
    order_date: new Date().toISOString().slice(0, 10),
    expected_ship_date: "",
    status: "nová",
    notes: "",
  });
  const [confirmedWithoutJobNumber, setConfirmedWithoutJobNumber] = useState(false);
  const jobStepReady =
    form.job_number.trim().length > 0 || confirmedWithoutJobNumber;
  const [selectedItems, setSelectedItems] = useState<SelectedOrderItem[]>([]);
  const [picker, setPicker] = useState<{ product_id: string; quantity: string; unit_price: string }>(
    EMPTY_PICKER
  );
  const [customData, setCustomData] = useState<Record<string, string | number | boolean>>({});

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    fetch("/api/iml/customers?scope=units")
      .then((r) => r.json())
      .then((d) => setCustomers(d.customers ?? []))
      .catch(() => {});
    fetch("/api/iml/capabilities")
      .then((r) => r.json())
      .then((d) => {
        setSupervisor(!!d.supervisor_override);
        setCanWrite(!!d.can_write);
      })
      .catch(() => {
        setSupervisor(false);
        setCanWrite(false);
      });
  }, []);

  const suggestOrderNumber = useCallback((documentKind: string) => {
    fetch(`/api/iml/orders/next-number?document_kind=${encodeURIComponent(documentKind)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.order_number) {
          setForm((f) => ({ ...f, order_number: d.order_number }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    suggestOrderNumber(form.document_kind);
    // pouze při změně typu dokumentu — první mount také
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.document_kind, suggestOrderNumber]);

  const loadProductsForCustomer = useCallback(
    (customerId: string) => {
      if (!customerId) {
        setProducts([]);
        return;
      }
      const q = supervisor
        ? `/api/iml/products?customer_id=${customerId}`
        : `/api/iml/products?customer_id=${customerId}&item_status=aktivní`;
      fetch(q)
        .then((r) => r.json())
        .then((d) => setProducts(d.products ?? []))
        .catch(() => setProducts([]));
    },
    [supervisor]
  );

  useEffect(() => {
    const cid = form.customer_id;
    if (!cid) {
      setAddresses([]);
      setProducts([]);
      setCheckedProductIds(new Set());
      setForm((f) => ({ ...f, shipping_address_id: "" }));
      return;
    }
    fetch(`/api/iml/customers/${cid}/shipping-addresses`)
      .then((r) => r.json())
      .then((d) => {
        const list: Address[] = d.addresses ?? [];
        setAddresses(list);
        const def = list.find((a) => a.is_default);
        setForm((f) => ({
          ...f,
          shipping_address_id: def ? String(def.id) : list.length === 1 ? String(list[0].id) : "",
        }));
      })
      .catch(() => setAddresses([]));
    loadProductsForCustomer(cid);
  }, [form.customer_id, loadProductsForCustomer]);

  const filteredProducts = useMemo(
    () => filterProductsByQuery(products, debouncedSearch),
    [products, debouncedSearch]
  );

  const productById = useMemo(() => {
    const m = new Map<number, Product>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  const selectedProductIds = useMemo(
    () => new Set(selectedItems.map((row) => row.product_id)),
    [selectedItems]
  );

  const pickerProducts = useMemo(
    () => filteredProducts.filter((p) => !selectedProductIds.has(p.id)),
    [filteredProducts, selectedProductIds]
  );

  const pickerQuantity = parseInt(picker.quantity, 10);
  const canAddPickerItem =
    !!picker.product_id && Number.isFinite(pickerQuantity) && pickerQuantity > 0;

  const hasValidItems = useMemo(
    () =>
      selectedItems.some((row) => {
        const q = parseInt(row.quantity, 10);
        return Number.isFinite(q) && q > 0;
      }),
    [selectedItems]
  );

  const handlePickerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (canAddPickerItem) addSelectedItem();
  };

  const addSelectedItem = () => {
    const pid = parseInt(picker.product_id, 10);
    if (!pid) {
      setError("Vyberte produkt.");
      return;
    }
    const qty = parseInt(picker.quantity, 10);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Zadejte množství větší než 0.");
      return;
    }
    const exists = selectedItems.some((row) => row.product_id === pid);
    if (exists) {
      setError("Produkt už je v položkách objednávky.");
      return;
    }
    setError("");
    setItemAddedMessage("Položka přidána. Můžete přidat další produkt nebo vytvořit objednávku.");
    setSelectedItems((prev) => [
      ...prev,
      {
        product_id: pid,
        quantity: String(qty),
        unit_price: picker.unit_price.trim(),
      },
    ]);
    setPicker(EMPTY_PICKER);
  };

  const setItemField = (
    index: number,
    key: "quantity" | "unit_price",
    value: string
  ) => {
    setSelectedItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [key]: value };
      return next;
    });
  };

  const removeItem = (index: number) => {
    setSelectedItems((prev) => {
      const removed = prev[index];
      if (removed) {
        setCheckedProductIds((ids) => {
          const next = new Set(ids);
          next.delete(removed.product_id);
          return next;
        });
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const toggleCheckedProduct = (productId: number) => {
    setCheckedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const allSelectedChecked =
    selectedItems.length > 0 &&
    selectedItems.every((row) => checkedProductIds.has(row.product_id));

  const toggleSelectAllItems = () => {
    if (allSelectedChecked) {
      setCheckedProductIds(new Set());
      return;
    }
    setCheckedProductIds(new Set(selectedItems.map((row) => row.product_id)));
  };

  const reloadProductsAfterFoilAssign = useCallback(async () => {
    const cid = form.customer_id;
    if (!cid) return;
    loadProductsForCustomer(cid);
    setCheckedProductIds(new Set());
  }, [form.customer_id, loadProductsForCustomer]);

  const submitOrder = async (withSupervisorOverride: boolean): Promise<boolean> => {
    const customerId = parseInt(form.customer_id, 10);
    const orderItems = selectedItems
      .map((row) => {
        const q = parseInt(row.quantity, 10);
        if (!q || q <= 0) return null;
        const up = row.unit_price.trim();
        const unitPrice = up !== "" ? parseFloat(up) : null;
        return {
          product_id: row.product_id,
          quantity: q,
          unit_price: unitPrice,
        };
      })
      .filter(Boolean) as { product_id: number; quantity: number; unit_price: number | null }[];

    const invalidQty = selectedItems.some((row) => {
      if (!row.product_id) return false;
      const q = parseInt(row.quantity, 10);
      return !Number.isFinite(q) || q <= 0;
    });
    if (invalidQty) {
      setError("Každá položka musí mít množství větší než 0.");
      setLoading(false);
      return false;
    }
    if (orderItems.length === 0) {
      setError("Přidejte alespoň jednu položku s množstvím větším než 0.");
      setLoading(false);
      return false;
    }

    const res = await fetch("/api/iml/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: customerId,
        order_number: form.order_number.trim(),
        job_number: form.job_number.trim() || null,
        confirmed_without_job_number: confirmedWithoutJobNumber,
        order_date: form.order_date,
        expected_ship_date: form.expected_ship_date.trim() || undefined,
        status: form.status,
        document_kind: form.document_kind,
        notes: form.notes || undefined,
        shipping_address_id: form.shipping_address_id
          ? parseInt(form.shipping_address_id, 10)
          : null,
        items: orderItems,
        custom_data: Object.keys(customData).length > 0 ? customData : undefined,
        supervisor_override: withSupervisorOverride,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data.field === "items") {
      if (supervisor) {
        setShowSupervisorModal(true);
        setLoading(false);
        return false;
      }
      setError(data.error ?? "Objednávku nelze uložit kvůli stavu produktu.");
      setLoading(false);
      return false;
    }
    if (!res.ok) {
      setError(data.error ?? "Chyba při ukládání");
      setLoading(false);
      return false;
    }

    setSaveMessage("Objednávka uložena, přesměrovávám…");
    router.push(`/iml/orders/${data.id}`);
    router.refresh();
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setItemAddedMessage("");
    setSaveMessage("");
    setLoading(true);
    try {
      const ok = await submitOrder(supervisorAck);
      if (!ok) setLoading(false);
    } catch {
      setError("Chyba při ukládání");
      setLoading(false);
    }
  };

  const confirmSupervisorModal = async () => {
    setSupervisorAck(true);
    setShowSupervisorModal(false);
    setLoading(true);
    setSaveMessage("");
    try {
      const ok = await submitOrder(true);
      if (!ok) setLoading(false);
    } catch {
      setError("Chyba při ukládání");
      setLoading(false);
    }
  };

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nová objednávka</h1>
          <p className="mt-1 text-gray-600">Zákazník, doručovací adresa a produkty</p>
        </div>
        <Link
          href="/iml/orders"
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Zpět
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
        )}
        {saveMessage && (
          <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{saveMessage}</div>
        )}

        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h2 className="text-sm font-semibold text-amber-900">Krok 1 – Číslo zakázky</h2>
          <p className="mt-1 text-xs text-amber-800">
            Pro párování s jiným systémem zadejte číslo zakázky. Pokud ho nemáte, výslovně potvrďte
            pokračování bez něj.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="block flex-1 text-sm">
              <span className="mb-1 block font-medium text-gray-700">Číslo zakázky</span>
              <input
                type="text"
                value={form.job_number}
                disabled={confirmedWithoutJobNumber}
                onChange={(e) => {
                  setForm({ ...form, job_number: e.target.value });
                  if (e.target.value.trim()) setConfirmedWithoutJobNumber(false);
                }}
                maxLength={50}
                placeholder="např. z ERP / výroby"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 disabled:bg-gray-100"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                if (form.job_number.trim()) return;
                if (!confirm(CONFIRM_WITHOUT_JOB_NUMBER_MESSAGE)) return;
                setConfirmedWithoutJobNumber(true);
                setForm((f) => ({ ...f, job_number: "" }));
              }}
              className={`shrink-0 rounded-lg border px-4 py-2 text-sm font-medium ${
                confirmedWithoutJobNumber
                  ? "border-amber-400 bg-amber-100 text-amber-900"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {confirmedWithoutJobNumber ? "Bez čísla zakázky (potvrzeno)" : "Pokračovat bez čísla zakázky"}
            </button>
          </div>
          {!jobStepReady && (
            <p className="mt-2 text-xs text-amber-700">
              Dokončete tento krok, aby bylo možné vyplnit zbytek objednávky.
            </p>
          )}
        </div>

        <fieldset disabled={!jobStepReady} className={!jobStepReady ? "opacity-50" : undefined}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-gray-700">Zákazník *</label>
            <select
              required
              value={form.customer_id}
              onChange={(e) => {
                setForm({ ...form, customer_id: e.target.value });
                setSelectedItems([]);
                setPicker(EMPTY_PICKER);
                setItemAddedMessage("");
              }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            >
              <option value="">— Vyberte —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Doručovací adresa (snapshot při vytvoření)
            </label>
            <select
              value={form.shipping_address_id}
              onChange={(e) => setForm({ ...form, shipping_address_id: e.target.value })}
              disabled={!form.customer_id}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 disabled:bg-gray-50"
            >
              <option value="">— Bez adresy / ruční doplnění později —</option>
              {addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {(a.label ?? "Adresa") + (a.city ? `, ${a.city}` : "")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Typ dokumentu *</label>
            <select
              value={form.document_kind}
              onChange={(e) =>
                setForm({ ...form, document_kind: e.target.value, order_number: "" })
              }
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            >
              {IML_ORDER_DOCUMENT_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Číslo objednávky *</label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={form.order_number}
                onChange={(e) => setForm({ ...form, order_number: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono"
              />
              <button
                type="button"
                onClick={() => suggestOrderNumber(form.document_kind)}
                className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                Navrhnout
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Datum přijetí *</label>
            <input
              type="date"
              required
              value={form.order_date}
              onChange={(e) => setForm({ ...form, order_date: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Plánovaná expedice</label>
            <input
              type="date"
              value={form.expected_ship_date}
              onChange={(e) => setForm({ ...form, expected_ship_date: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Stav</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            >
              {IML_ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {imlOrderStatusLabel(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-gray-700">Poznámky</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={2}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </div>
        </div>

        {supervisor && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-sm text-amber-900">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={supervisorAck}
                onChange={(e) => setSupervisorAck(e.target.checked)}
              />
              Povolit řádky s produkty mimo stav „aktivní“ (supervisor)
            </label>
          </div>
        )}

        <div className="mt-6">
          <CustomFieldsFormSection
            entity="orders"
            values={customData}
            onChange={setCustomData}
          />
        </div>

        <div className="mt-6">
          <h3 className="mb-3 text-sm font-semibold text-gray-700">Produkty zákazníka</h3>
          {!form.customer_id ? (
            <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-sm text-gray-500">
              Vyberte zákazníka pro načtení produktů.
            </p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Search className="h-4 w-4 text-gray-400" />
                <input
                  type="search"
                  placeholder="Filtrovat podle kódu nebo názvu…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="min-w-[240px] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
                <span className="text-xs text-gray-500">{filteredProducts.length} řádků</span>
              </div>
              <div className="mb-3 grid gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 md:grid-cols-4">
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-gray-700">Produkt</label>
                  <select
                    value={picker.product_id}
                    onChange={(e) => setPicker((prev) => ({ ...prev, product_id: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  >
                    <option value="">— Vyberte produkt —</option>
                    {pickerProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {(p.ig_code ?? `#${p.id}`) + " — " + (p.client_name ?? p.ig_short_name ?? "Bez názvu")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">Množství</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={picker.quantity}
                    onChange={(e) => setPicker((prev) => ({ ...prev, quantity: e.target.value }))}
                    onKeyDown={handlePickerKeyDown}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-right"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">Cena/ks</label>
                  <input
                    type="number"
                    step="0.01"
                    value={picker.unit_price}
                    onChange={(e) => setPicker((prev) => ({ ...prev, unit_price: e.target.value }))}
                    onKeyDown={handlePickerKeyDown}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-right"
                  />
                </div>
                <div className="md:col-span-4">
                  <button
                    type="button"
                    onClick={addSelectedItem}
                    disabled={!canAddPickerItem}
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Přidat položku
                  </button>
                </div>
              </div>
              {selectedItems.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                    Přidané položky: {selectedItems.length}
                  </span>
                </div>
              )}
              {itemAddedMessage && (
                <p className="mb-2 text-sm text-green-600">{itemAddedMessage}</p>
              )}
              {selectedItems.length > 0 && (
                <div className="mb-3 space-y-3">
                  <OrderBulkPricingBar
                    items={selectedItems}
                    selectedIndexes={selectedItems
                      .map((row, index) =>
                        checkedProductIds.has(row.product_id) ? index : -1
                      )
                      .filter((i) => i >= 0)}
                    productsById={productById}
                    onApply={setSelectedItems}
                    disabled={loading}
                  />
                  {canWrite && (
                    <OrderBulkAssignFoilBar
                      selectedProductIds={[...checkedProductIds]}
                      productsById={productById}
                      onApplied={reloadProductsAfterFoilAssign}
                      disabled={loading}
                    />
                  )}
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">
                        <input
                          type="checkbox"
                          checked={allSelectedChecked}
                          onChange={toggleSelectAllItems}
                          aria-label="Vybrat všechny položky"
                          className="rounded border-gray-300"
                        />
                      </th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">Kód IG</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">Název u klienta</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">Fólie</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">Tvar</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-700">Skladem</th>
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">Stav</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-700">Množství</th>
                      <th className="px-3 py-2 text-right font-semibold text-gray-700">Cena/ks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedItems.map((row, index) => {
                      const p = productById.get(row.product_id);
                      if (!p) return null;
                      const st = p.item_status?.trim() || "";
                      const inactive = st !== "" && st !== "aktivní";
                      return (
                        <tr
                          key={`${row.product_id}-${index}`}
                          className={`border-b border-gray-100 ${inactive ? "bg-amber-50/50" : ""}`}
                        >
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={checkedProductIds.has(row.product_id)}
                              onChange={() => toggleCheckedProduct(row.product_id)}
                              aria-label={`Vybrat ${p.ig_code ?? row.product_id}`}
                              className="rounded border-gray-300"
                            />
                          </td>
                          <td className="px-3 py-2 font-mono">{p.ig_code ?? "—"}</td>
                          <td className="px-3 py-2">{p.client_name ?? p.ig_short_name ?? "—"}</td>
                          <td className="px-3 py-2 text-gray-700">{formatProductFoilLabel(p)}</td>
                          <td className="px-3 py-2 font-mono text-xs text-gray-700">
                            {p.label_shape_code?.trim() ||
                              (p.shape_id != null ? `#${p.shape_id}` : "—")}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {p.stock_quantity != null ? p.stock_quantity : "—"}
                          </td>
                          <td className="px-3 py-2">
                            {inactive ? (
                              <span className="rounded bg-amber-200 px-1.5 py-0.5 text-xs">
                                {p.item_status}
                              </span>
                            ) : (
                              <span className="text-gray-600">{p.item_status ?? "—"}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.quantity}
                              onChange={(e) => setItemField(index, "quantity", e.target.value)}
                              placeholder="0"
                              className="w-24 rounded border border-gray-300 px-2 py-1 text-right"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={row.unit_price}
                              onChange={(e) => setItemField(index, "unit_price", e.target.value)}
                              placeholder="—"
                              className="w-24 rounded border border-gray-300 px-2 py-1 text-right"
                            />
                            <button
                              type="button"
                              onClick={() => removeItem(index)}
                              className="ml-2 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                            >
                              Odebrat
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {selectedItems.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-3 py-4 text-center text-sm text-gray-500">
                          Zatím nejsou přidané žádné položky.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="mt-6 flex gap-2">
          <button
            type="submit"
            disabled={loading || !hasValidItems || !jobStepReady}
            className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {loading ? "Ukládám objednávku…" : "Vytvořit objednávku"}
          </button>
          <Link
            href="/iml/orders"
            className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            Zrušit
          </Link>
        </div>
        </fieldset>
      </form>

      {showSupervisorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900">Neaktivní produkt v objednávce</h3>
            <p className="mt-2 text-sm text-gray-600">
              Objednávka obsahuje produkt, který není ve stavu „aktivní“. Jako supervisor můžete
              pokračovat.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSupervisorModal(false);
                  setLoading(false);
                }}
                className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
              >
                Zrušit
              </button>
              <button
                type="button"
                onClick={confirmSupervisorModal}
                className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
              >
                Potvrdit jako supervisor
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
