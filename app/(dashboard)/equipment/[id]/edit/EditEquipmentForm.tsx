"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import {
  EQUIPMENT_ITEM_STATUS,
  isEquipmentItemStatus,
  type EquipmentItemStatus,
} from "@/lib/equipment-status";
import { EquipmentResponsibleEditor } from "../../_components/EquipmentResponsibleEditor";
import { readApiResponse } from "@/lib/equipment/api-response";
import { COST_CENTERS, SMALL_ASSET_GL_ACCOUNT } from "@/lib/equipment/cost-centers";
import { FIELD_GRID, FORM_FOCUS_CLEARANCE, FORM_WIDTH, FormActions, FormFieldset, FormHeader, FormSection } from "../../_components/FormLayout";
import { Alert } from "../../_components/ui/Alert";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { DateInput } from "../../_components/ui/DateInput";
import { Field, Input, Textarea } from "../../_components/ui/Field";
import { Select } from "../../_components/ui/Select";

type AccountingField = "in_service_date" | "cost_center" | "gl_account";

type Category = {
  id: number;
  name: string;
  code: string;
  responsible_user_id?: number | null;
  users_responsible?: { id: number; first_name: string; last_name: string } | null;
};
type Room = { id: number; name: string; code: string };

type EquipmentFormState = {
  name: string;
  brand: string;
  model: string;
  serial_number: string;
  description: string;
  category_id: string;
  purchase_date: string;
  purchase_price: string;
  supplier: string;
  invoice_number: string;
  status: EquipmentItemStatus;
  location: string;
  notes: string;
  room_id: string;
  warranty_until: string;
  last_service_at: string;
  disposed_at: string;
  disposal_reason: string;
  in_service_date: string;
  cost_center: string;
  gl_account: string;
};
type Equipment = {
  id: number;
  name: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  description: string | null;
  category_id: number;
  purchase_date: string | null;
  purchase_price: number | null;
  supplier: string | null;
  invoice_number: string | null;
  status: string;
  location: string | null;
  notes: string | null;
};

export function EditEquipmentForm({ canManageRegister }: { canManageRegister: boolean }) {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const [categories, setCategories] = useState<Category[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState<{ field: AccountingField; message: string } | null>(null);
  const [form, setForm] = useState<EquipmentFormState>({
    name: "",
    brand: "",
    model: "",
    serial_number: "",
    description: "",
    category_id: "",
    purchase_date: "",
    purchase_price: "",
    supplier: "",
    invoice_number: "",
    status: EQUIPMENT_ITEM_STATUS.SKLADEM,
    location: "",
    notes: "",
    room_id: "",
    warranty_until: "",
    last_service_at: "",
    disposed_at: "",
    disposal_reason: "",
    in_service_date: "",
    cost_center: "",
    gl_account: "",
  });

  useEffect(() => {
    Promise.all([
      fetch(`/api/equipment/categories`).then((r) => r.json()),
      fetch(`/api/equipment/${id}`).then((r) => r.json()),
      fetch(`/api/equipment/rooms`).then((r) => r.json()),
    ]).then(([cats, item, roomsData]) => {
      setCategories(Array.isArray(cats) ? cats : []);
      setRooms(Array.isArray(roomsData) ? roomsData : []);
      if (item?.id) {
        const statusRaw = item.status ?? "";
        setForm({
          name: item.name,
          brand: item.brand ?? "",
          model: item.model ?? "",
          serial_number: item.serial_number ?? "",
          description: item.description ?? "",
          category_id: String(item.category_id),
          purchase_date: item.purchase_date
            ? new Date(item.purchase_date).toISOString().slice(0, 10)
            : "",
          purchase_price: item.purchase_price != null ? String(item.purchase_price) : "",
          supplier: item.supplier ?? "",
          invoice_number: item.invoice_number ?? "",
          status: isEquipmentItemStatus(statusRaw)
            ? statusRaw
            : EQUIPMENT_ITEM_STATUS.SKLADEM,
          location: item.location ?? "",
          notes: item.notes ?? "",
          room_id: item.room_id != null ? String(item.room_id) : "",
          warranty_until: item.warranty_until
            ? new Date(item.warranty_until).toISOString().slice(0, 10)
            : "",
          last_service_at: item.last_service_at
            ? new Date(item.last_service_at).toISOString().slice(0, 10)
            : "",
          disposed_at: item.disposed_at
            ? new Date(item.disposed_at).toISOString().slice(0, 10)
            : "",
          disposal_reason: item.disposal_reason ?? "",
          in_service_date: item.in_service_date
            ? new Date(item.in_service_date).toISOString().slice(0, 10)
            : "",
          cost_center: item.cost_center ?? "",
          gl_account: item.gl_account ?? "",
        });
      }
    }).catch(() => setError("Chyba při načítání"))
      .finally(() => setLoadingData(false));
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setFieldError(null);
    setLoading(true);

    // Účetní údaje posílá jen správa evidence (server je ostatním stejně ignoruje).
    const { in_service_date, cost_center, gl_account, ...rest } = form;
    const accounting = canManageRegister ? { in_service_date, cost_center, gl_account } : {};

    try {
      const res = await fetch(`/api/equipment/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rest,
          ...accounting,
          purchase_date: form.purchase_date || null,
          purchase_price: form.purchase_price ? parseFloat(form.purchase_price) : null,
          room_id: form.room_id || null,
          warranty_until: form.warranty_until || null,
          last_service_at: form.last_service_at || null,
          disposed_at: form.disposed_at || null,
          disposal_reason: form.disposal_reason || null,
        }),
      });

      const result = await readApiResponse<{ success: true }>(res, "Chyba při ukládání");

      if (!result.ok) {
        if (
          result.field === "in_service_date" ||
          result.field === "cost_center" ||
          result.field === "gl_account"
        ) {
          setFieldError({ field: result.field, message: result.error });
        } else {
          setError(result.error);
        }
        setLoading(false);
        return;
      }

      router.push(`/equipment/${id}`);
      router.refresh();
    } catch {
      setError("Chyba při ukládání");
      setLoading(false);
    }
  };

  const setAccounting = (field: AccountingField, value: string) => {
    setForm({ ...form, [field]: value });
    if (fieldError?.field === field) setFieldError(null);
  };
  const accountingError = (field: AccountingField) => (fieldError?.field === field ? fieldError.message : undefined);

  if (loadingData) {
    return (
      <div className={FORM_WIDTH}>
        <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-8 text-center">
          <p className="m-0 text-[var(--mj-ink-muted)]">Načítání…</p>
        </div>
      </div>
    );
  }

  const category = categories.find((c) => String(c.id) === form.category_id);

  return (
    <div className={`${FORM_WIDTH} flex flex-col gap-6`}>
      <FormHeader backHref={`/equipment/${id}`} title="Upravit vybavení" subtitle={form.name || "Vybavení"} />

      <form onSubmit={handleSubmit} className={`flex flex-col gap-6 ${FORM_FOCUS_CLEARANCE}`}>
        {error && <Alert tone="danger">{error}</Alert>}

        <FormSection title="Položka">
          <div className={FIELD_GRID}>
            <Field label="Název" htmlFor="edit-name" required className="sm:col-span-2">
              <Input
                id="edit-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Kategorie" htmlFor="edit-category" required>
              <Select
                id="edit-category"
                required
                value={form.category_id}
                onChange={(value) => setForm({ ...form, category_id: value })}
                placeholder="Vyberte kategorii"
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </Field>
            {form.category_id ? (
              <div className="sm:col-span-2">
                <EquipmentResponsibleEditor
                  key={form.category_id}
                  categoryId={parseInt(form.category_id, 10)}
                  categoryName={category?.name ?? ""}
                  currentUserId={category?.responsible_user_id ?? null}
                  currentPerson={category?.users_responsible ?? null}
                  canEdit={false}
                  layout="field"
                />
              </div>
            ) : null}
            <Field label="Status" htmlFor="edit-status">
              <Select
                id="edit-status"
                value={form.status}
                onChange={(v) => {
                  setForm({
                    ...form,
                    status: isEquipmentItemStatus(v)
                      ? v
                      : EQUIPMENT_ITEM_STATUS.SKLADEM,
                  });
                }}
                options={[
                  { value: EQUIPMENT_ITEM_STATUS.SKLADEM, label: "Skladem" },
                  { value: EQUIPMENT_ITEM_STATUS.PRIRAZENO, label: "Přiřazeno" },
                  { value: EQUIPMENT_ITEM_STATUS.SERVIS, label: "Servis" },
                  { value: EQUIPMENT_ITEM_STATUS.VYRAZENO, label: "Vyřazeno" },
                ]}
              />
            </Field>
            <Field label="Značka" htmlFor="edit-brand">
              <Input
                id="edit-brand"
                type="text"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
              />
            </Field>
            <Field label="Model" htmlFor="edit-model">
              <Input
                id="edit-model"
                type="text"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            </Field>
            <Field label="Sériové číslo" htmlFor="edit-serial-number">
              <Input
                id="edit-serial-number"
                type="text"
                value={form.serial_number}
                onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
              />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Nákup">
          <div className={FIELD_GRID}>
            <Field label="Datum nákupu" htmlFor="edit-purchase-date">
              <DateInput
                id="edit-purchase-date"
                value={form.purchase_date}
                onChange={(iso) => setForm({ ...form, purchase_date: iso })}
              />
            </Field>
            <Field label="Pořizovací cena (Kč)" htmlFor="edit-purchase-price">
              <Input
                id="edit-purchase-price"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={form.purchase_price}
                onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                placeholder="např. 25000"
                className="tabular-nums"
              />
            </Field>
            <Field label="Dodavatel" htmlFor="edit-supplier">
              <Input
                id="edit-supplier"
                type="text"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
              />
            </Field>
            <Field label="Číslo faktury" htmlFor="edit-invoice-number">
              <Input
                id="edit-invoice-number"
                type="text"
                value={form.invoice_number}
                onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
              />
            </Field>
          </div>
          {canManageRegister ? (
            <FormFieldset legend="Účetní údaje (správa evidence)">
              <div className="grid gap-5 sm:grid-cols-3">
                {/* Field: chyba ze serveru se ukáže jednou (DateInput pak vlastní hlášku nekreslí). */}
                <Field label="Datum zařazení" htmlFor="edit-in-service-date" error={accountingError("in_service_date")}>
                  <DateInput
                    value={form.in_service_date}
                    onChange={(iso) => setAccounting("in_service_date", iso)}
                  />
                </Field>
                <Field label="Středisko" htmlFor="edit-cost-center" error={accountingError("cost_center")}>
                  <Select
                    id="edit-cost-center"
                    value={form.cost_center}
                    onChange={(value) => setAccounting("cost_center", value)}
                    allLabel="— Nezadáno —"
                    options={[
                      ...(form.cost_center && !COST_CENTERS.some((c) => c.code === form.cost_center)
                        ? [{ value: form.cost_center, label: `${form.cost_center} (mimo číselník)` }]
                        : []),
                      ...COST_CENTERS.map((c) => ({ value: c.code, label: `${c.code} – ${c.name}` })),
                    ]}
                  />
                </Field>
                <Field label="Účet" htmlFor="edit-gl-account" error={accountingError("gl_account")}>
                  <Input
                    id="edit-gl-account"
                    type="text"
                    inputMode="numeric"
                    value={form.gl_account}
                    onChange={(e) => setAccounting("gl_account", e.target.value)}
                    placeholder={`např. ${SMALL_ASSET_GL_ACCOUNT}`}
                    className="font-mono"
                  />
                </Field>
              </div>
            </FormFieldset>
          ) : null}
        </FormSection>

        <FormSection title="Umístění a vyřazení">
          <div className={FIELD_GRID}>
            <Field label="Umístění (text)" htmlFor="edit-location">
              <Input
                id="edit-location"
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </Field>
            <Field label="Místnost" htmlFor="edit-room">
              <Select
                id="edit-room"
                value={form.room_id}
                onChange={(value) => setForm({ ...form, room_id: value })}
                allLabel="— Bez místnosti —"
                options={rooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
              />
            </Field>
            <Field label="Záruka do" htmlFor="edit-warranty">
              <DateInput
                id="edit-warranty"
                value={form.warranty_until}
                onChange={(iso) => setForm({ ...form, warranty_until: iso })}
              />
            </Field>
            <Field label="Vyřazeno dne" htmlFor="edit-disposed-at">
              <DateInput
                id="edit-disposed-at"
                value={form.disposed_at}
                onChange={(iso) => setForm({ ...form, disposed_at: iso })}
              />
            </Field>
            <Field label="Důvod vyřazení" htmlFor="edit-disposal-reason" className="sm:col-span-2">
              <Input
                id="edit-disposal-reason"
                type="text"
                value={form.disposal_reason}
                onChange={(e) => setForm({ ...form, disposal_reason: e.target.value })}
              />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Popis a poznámky">
          <Field label="Popis" htmlFor="edit-description">
            <Textarea
              id="edit-description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
            />
          </Field>
          <Field label="Poznámky" htmlFor="edit-notes">
            <Textarea
              id="edit-notes"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={2}
              className="min-h-[64px]"
            />
          </Field>
        </FormSection>

        <FormActions>
          <ButtonLink href={`/equipment/${id}`} variant="ghost">
            Zrušit
          </ButtonLink>
          <Button
            type="submit"
            variant="primary"
            disabled={loading}
            aria-busy={loading || undefined}
            // Stará chyba ze serveru se smaže už při kliknutí, ještě před nativní kontrolou formuláře:
            // jinak by Field se starou chybou zakryl hlášku DateInput o neplatném ručním zápisu.
            // (Enter v poli formulář odešle také přes klik na toto výchozí tlačítko.)
            onClick={() => setFieldError(null)}
          >
            {loading ? "Ukládám…" : "Uložit"}
          </Button>
        </FormActions>
      </form>
    </div>
  );
}
