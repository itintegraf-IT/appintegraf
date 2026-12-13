"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, Printer } from "lucide-react";
import { EquipmentResponsibleEditor } from "../_components/EquipmentResponsibleEditor";
import {
  CHOICE,
  FIELD_GRID,
  FORM_FOCUS_CLEARANCE,
  FORM_WIDTH,
  FormActions,
  FormFieldset,
  FormHeader,
  FormSection,
} from "../_components/FormLayout";
import { LabelPrintDialog } from "../_components/LabelPrintDialog";
import { Alert } from "../_components/ui/Alert";
import { Button, ButtonLink, buttonClasses } from "../_components/ui/Button";
import { DateInput } from "../_components/ui/DateInput";
import { Field, FieldError, Input, Label, Textarea } from "../_components/ui/Field";
import { Select } from "../_components/ui/Select";
import { labelsCountLabel } from "@/lib/equipment/label-text";
import { readApiResponse } from "@/lib/equipment/api-response";
import {
  DEPRECIABLE_ASSET_THRESHOLD_CZK,
  MAX_UNITS_PER_CREATE,
  type NewItemField,
  unitsLabel,
  validateNewItemInput,
} from "@/lib/equipment/new-item-validation";

type Category = {
  id: number;
  name: string;
  code: string;
  responsible_user_id?: number | null;
  users_responsible?: { id: number; first_name: string; last_name: string } | null;
};
type Room = { id: number; name: string; code: string };
type Created = { id: number; ids: number[]; count: number; asset_tags: (string | null)[] };

type Props = {
  initialRoomId: string;
};

/** Prvek, na který se přesune fokus při chybě pole (inventární číslo má cíl podle zvolené varianty). */
const FIELD_INPUT_ID: Record<NewItemField, string> = {
  name: "eq-name",
  category: "eq-category",
  purchaseDate: "eq-date",
  purchasePrice: "eq-price",
  invoiceNumber: "eq-invoice",
  supplier: "eq-supplier",
  brand: "eq-brand",
  model: "eq-model",
  units: "eq-units",
  serials: "eq-serial-0",
  assetTag: "eq-asset-tag",
  room: "eq-room",
  warranty: "eq-warranty",
  description: "eq-description",
  notes: "eq-notes",
};

function isNewItemField(value: string | undefined): value is NewItemField {
  return value !== undefined && value in FIELD_INPUT_ID;
}

/** Stejné čtení ceny jako na serveru (mezery a desetinná čárka). */
function parsePriceInput(value: string): number | null {
  const raw = value.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : null;
}

function isAboveThreshold(priceText: string): boolean {
  const price = parsePriceInput(priceText);
  return price !== null && price > DEPRECIABLE_ASSET_THRESHOLD_CZK;
}

/** Dnešní datum v Praze (YYYY-MM-DD) — horní mez data pořízení. */
function todayInPrague(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date());
}

const EMPTY_FORM = {
  name: "",
  brand: "",
  model: "",
  description: "",
  category_id: "",
  purchase_date: "",
  purchase_price: "",
  supplier: "",
  invoice_number: "",
  notes: "",
  room_id: "",
  warranty_until: "",
};
type FormKey = keyof typeof EMPTY_FORM;

export function AddEquipmentForm({ initialRoomId }: Props) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadError, setLoadError] = useState("");
  const [banner, setBanner] = useState("");
  const [fieldError, setFieldError] = useState<{ field: NewItemField; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelsDone, setLabelsDone] = useState("");
  const [unitsText, setUnitsText] = useState("1");
  const [serials, setSerials] = useState<string[]>([""]);
  const [tagMode, setTagMode] = useState<"series" | "manual">("series");
  const [manualTag, setManualTag] = useState("");
  const [confirmSmall, setConfirmSmall] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM, room_id: initialRoomId });
  /** Mění se při vyprázdnění formuláru na místě (`startNext`), aby DateInput zahodil rozepsaný text a chybu. */
  const [resetKey, setResetKey] = useState(0);
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = async <T,>(url: string, failure: string, apply: (data: T) => void) => {
      try {
        const result = await readApiResponse<T>(await fetch(url), failure);
        if (result.ok) apply(result.data);
        else setLoadError(result.error);
      } catch {
        setLoadError(failure);
      }
    };
    void load<Category[]>(
      "/api/equipment/categories?for=write",
      "Nepodařilo se načíst skupiny majetku. Obnovte stránku.",
      (data) => setCategories(Array.isArray(data) ? data : [])
    );
    void load<Room[]>("/api/equipment/rooms", "Nepodařilo se načíst místnosti. Obnovte stránku.", (data) =>
      setRooms(Array.isArray(data) ? data : [])
    );
  }, []);

  const unitsValue = /^\d+$/.test(unitsText.trim()) ? Number(unitsText.trim()) : NaN;
  const unitCount = unitsValue >= 1 && unitsValue <= MAX_UNITS_PER_CREATE ? unitsValue : 1;
  const multi = unitCount > 1;
  const aboveThreshold = isAboveThreshold(form.purchase_price);
  const effectiveTagMode = multi ? "series" : tagMode;
  const selectedCategory = categories.find((c) => String(c.id) === form.category_id);
  const assetTagTarget = effectiveTagMode === "manual" ? "manual" : aboveThreshold ? "confirm" : "series";

  const err = (field: NewItemField) => (fieldError?.field === field ? fieldError.message : null);
  const errorProps = (field: NewItemField) =>
    err(field) ? { "aria-invalid": true, "aria-describedby": `${FIELD_INPUT_ID[field]}-error` } : {};
  const clearError = (field: NewItemField) => {
    if (fieldError?.field === field) setFieldError(null);
  };
  const setField = (key: FormKey, field: NewItemField, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    clearError(field);
  };

  const showBanner = (message: string) => {
    setBanner(message);
    requestAnimationFrame(() => {
      bannerRef.current?.focus();
      bannerRef.current?.scrollIntoView({ block: "center" });
    });
  };
  const showFieldError = (field: NewItemField, message: string) => {
    setFieldError({ field, message });
    requestAnimationFrame(() => {
      const el = document.getElementById(FIELD_INPUT_ID[field]);
      el?.focus();
      el?.scrollIntoView({ block: "center" });
    });
  };

  const onPriceChange = (value: string) => {
    const nowAbove = isAboveThreshold(value);
    if (nowAbove !== aboveThreshold) {
      setConfirmSmall(false);
      // Odepisovaný majetek má číslo z ABRA Gen → nabídnout rovnou ruční zadání.
      if (nowAbove && !multi) setTagMode("manual");
      if (!nowAbove && !manualTag.trim()) setTagMode("series");
    }
    setField("purchase_price", "purchasePrice", value);
  };

  const buildPayload = (): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      ...form,
      room_id: form.room_id || null,
      warranty_until: form.warranty_until || null,
      // Prázdný počet je chyba (žádné tiché „1“).
      unit_count: unitsText.trim() || "0",
    };
    if (multi) payload.serial_numbers = Array.from({ length: unitCount }, (_, i) => (serials[i] ?? "").trim());
    else payload.serial_number = serials[0] ?? "";
    if (effectiveTagMode === "manual") payload.manual_asset_tag = manualTag;
    if (aboveThreshold && effectiveTagMode === "series" && confirmSmall) payload.confirm_small_asset = true;
    return payload;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setBanner("");
    setFieldError(null);
    // Formulář má noValidate: neplatné ručně zapsané datum (DateInput) by se jinak odeslalo jako prázdné pole.
    // checkValidity vyvolá u pole událost invalid → DateInput ukáže svou hlášku (stará chyba pole je pryč)
    // a vezme si fokus.
    if (!e.currentTarget.checkValidity()) return;

    const payload = buildPayload();
    const check = validateNewItemInput(payload, { canSetManualTag: true, today: new Date() });
    if (!check.ok) {
      if (check.field) showFieldError(check.field, check.error);
      else showBanner(check.error);
      return;
    }

    setLoading(true);
    let leaving = false;
    try {
      const res = await fetch("/api/equipment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await readApiResponse<Created>(res, "Majetek se nepodařilo zařadit. Zkuste to znovu.");
      if (!result.ok) {
        if (!result.sessionExpired && isNewItemField(result.field)) showFieldError(result.field, result.error);
        else showBanner(result.error);
        return;
      }
      if (result.data.count > 1) {
        setCreated(result.data);
        window.scrollTo({ top: 0 });
        return;
      }
      // Tlačítko zůstane neaktivní až do otevření detailu (žádné druhé zařazení).
      leaving = true;
      router.push(`/equipment/${result.data.id}`);
      router.refresh();
    } catch {
      showBanner(
        "Spojení se serverem selhalo. Majetek se možná zařadil — než ho zadáte znovu, zkontrolujte seznam majetku."
      );
    } finally {
      if (!leaving) setLoading(false);
    }
  };

  /** Další položka ze stejného dokladu: doklad zůstane, zbytek se vyprázdní. */
  const startNext = () => {
    setForm((prev) => ({
      ...EMPTY_FORM,
      invoice_number: prev.invoice_number,
      purchase_date: prev.purchase_date,
      supplier: prev.supplier,
      room_id: prev.room_id,
    }));
    setUnitsText("1");
    setSerials([""]);
    setTagMode("series");
    setManualTag("");
    setConfirmSmall(false);
    setCreated(null);
    setBanner("");
    setFieldError(null);
    setResetKey((k) => k + 1);
  };

  const errorNode = (field: NewItemField) =>
    err(field) ? <FieldError id={`${FIELD_INPUT_ID[field]}-error`}>{err(field)}</FieldError> : null;

  const header = (
    <FormHeader
      backHref="/equipment?scope=all"
      title="Zařadit majetek"
      subtitle="Nákup drobného majetku do evidence podle dokladu. Inventární číslo přidělí aplikace z číselné řady."
    />
  );

  if (created) {
    return (
      <div className={`${FORM_WIDTH} flex flex-col gap-6`}>
        {header}
        <div
          role="status"
          className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-6 text-[var(--mj-ink)]"
        >
          <p className="m-0 flex items-center gap-2 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums">
            <CircleCheck className="h-5 w-5 shrink-0 text-[var(--mj-success)]" aria-hidden />
            Zařazeno {unitsLabel(created.count)}
          </p>
          <p className="m-0 mt-1 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
            {form.name} · doklad {form.invoice_number}
          </p>
          <p className="m-0 mt-4 text-[13px] leading-[18px] font-bold">Přidělená inventární čísla (otevřou detail kusu):</p>
          <ul className="m-0 mt-2 grid list-none gap-2 p-0 sm:grid-cols-3">
            {created.ids.map((id, i) => (
              <li key={id}>
                <Link
                  href={`/equipment/${id}`}
                  className={buttonClasses({ variant: "secondary" }, "w-full justify-start font-mono font-normal")}
                >
                  {created.asset_tags[i] ?? `#${id}`}
                </Link>
              </li>
            ))}
          </ul>
          {labelsDone ? (
            <p role="status" className="m-0 mt-4 flex items-center gap-2 text-[14px] leading-5 font-bold text-[var(--mj-success)]">
              <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
              {labelsDone}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-2">
            <Button onClick={() => setLabelsOpen(true)}>
              <Printer className="h-4 w-4" aria-hidden />
              Tisk štítků ({created.count})
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setLabelsDone("");
                startNext();
              }}
            >
              Zařadit další položku z dokladu
            </Button>
            <ButtonLink href="/equipment?scope=all">Přejít na seznam majetku</ButtonLink>
          </div>
        </div>
        <LabelPrintDialog
          open={labelsOpen}
          kind="item"
          ids={created.ids}
          canConfirm
          onClose={() => setLabelsOpen(false)}
          onConfirmed={(_ids, updated) => setLabelsDone(`Štítky označeny jako vytištěné: ${labelsCountLabel(updated)}.`)}
        />
      </div>
    );
  }

  return (
    <div className={`${FORM_WIDTH} flex flex-col gap-6`}>
      {header}

      <form noValidate onSubmit={(e) => void handleSubmit(e)} className={`flex flex-col gap-6 ${FORM_FOCUS_CLEARANCE}`}>
        {loadError ? <Alert tone="danger">{loadError}</Alert> : null}
        {banner ? (
          <Alert ref={bannerRef} tone="danger" tabIndex={-1} className="outline-none">
            {banner}
          </Alert>
        ) : null}

        <FormSection title="Doklad o pořízení">
          <div className={FIELD_GRID}>
            <Field label="Doklad (číslo faktury)" htmlFor="eq-invoice" required error={err("invoiceNumber")}
              hint="Faktura, dodací list nebo jiný doklad o pořízení.">
              <Input id="eq-invoice" type="text" maxLength={100} value={form.invoice_number}
                onChange={(e) => setField("invoice_number", "invoiceNumber", e.target.value)}
                placeholder="např. FP-2026-0815" />
            </Field>
            {/* Field: chyba z kontroly se ukáže jednou (DateInput pak vlastní hlášku nekreslí). */}
            <Field label="Datum pořízení" htmlFor="eq-date" required error={err("purchaseDate")}>
              <DateInput key={`date-${resetKey}`} max={todayInPrague()} value={form.purchase_date}
                onChange={(iso) => setField("purchase_date", "purchaseDate", iso)} />
            </Field>
            <div className="flex min-w-0 flex-col gap-2">
              <Field label="Pořizovací cena za kus bez DPH (Kč)" htmlFor="eq-price" required error={err("purchasePrice")}
                hint="Bez DPH. Pokud jste DPH neuplatnili (bez nároku na odpočet), zadejte cenu s DPH.">
                <Input id="eq-price" type="text" inputMode="decimal" value={form.purchase_price}
                  onChange={(e) => onPriceChange(e.target.value)} placeholder="např. 24 990,50"
                  className="tabular-nums" />
              </Field>
              {aboveThreshold ? (
                <Alert tone="warning">
                  Cena je nad 80 000 Kč — takový majetek je odepisovaný a eviduje se v ABRA Gen. Níže zadejte jeho
                  inventární číslo z Gen.
                </Alert>
              ) : null}
            </div>
            <Field label="Dodavatel" htmlFor="eq-supplier" error={err("supplier")}>
              <Input id="eq-supplier" type="text" maxLength={200} value={form.supplier}
                onChange={(e) => setField("supplier", "supplier", e.target.value)} />
            </Field>
          </div>

          <FormFieldset legend="Inventární číslo">
            <div className="flex flex-col gap-2 text-[14px] leading-5">
              <label className="flex min-h-9 cursor-pointer items-center gap-2">
                <input id={assetTagTarget === "series" ? "eq-asset-tag" : undefined} type="radio" name="tag-mode"
                  className={CHOICE} checked={effectiveTagMode === "series"}
                  onChange={() => { setTagMode("series"); clearError("assetTag"); }} />
                Přidělit automaticky z číselné řady drobného majetku
              </label>
              {multi ? (
                <p className="m-0 text-[var(--mj-ink-muted)]">Více kusů najednou dostane po sobě jdoucí čísla z řady.</p>
              ) : (
                <>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2">
                    <input type="radio" name="tag-mode" className={CHOICE} checked={effectiveTagMode === "manual"}
                      onChange={() => { setTagMode("manual"); clearError("assetTag"); }} />
                    Zadat ručně — číslo z ABRA Gen (odepisovaný majetek)
                  </label>
                  {effectiveTagMode === "manual" ? (
                    <Input id="eq-asset-tag" type="text" maxLength={40} value={manualTag}
                      onChange={(e) => { setManualTag(e.target.value); clearError("assetTag"); }}
                      aria-label="Inventární číslo z ABRA Gen" placeholder="např. 1215"
                      className="max-w-xs font-mono" invalid={Boolean(err("assetTag"))} {...errorProps("assetTag")} />
                  ) : null}
                </>
              )}
              {aboveThreshold && effectiveTagMode === "series" ? (
                <label className="flex cursor-pointer items-start gap-2 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-warning)] bg-[var(--mj-warning-soft)] p-3 text-[var(--mj-ink)]">
                  <input id={assetTagTarget === "confirm" ? "eq-asset-tag" : undefined} type="checkbox"
                    checked={confirmSmall} className={`${CHOICE} mt-0.5`}
                    onChange={(e) => { setConfirmSmall(e.target.checked); clearError("assetTag"); }}
                    {...errorProps("assetTag")} />
                  <span>Jde o drobný majetek — přesto přidělit číslo z řady.</span>
                </label>
              ) : null}
            </div>
            {err("assetTag") ? <div className="mt-2">{errorNode("assetTag")}</div> : null}
          </FormFieldset>
        </FormSection>

        <FormSection title="Položka">
          <div className={FIELD_GRID}>
            <Field label="Název" htmlFor="eq-name" required error={err("name")} className="sm:col-span-2">
              <Input id="eq-name" type="text" maxLength={200} value={form.name}
                onChange={(e) => setField("name", "name", e.target.value)} />
            </Field>
            <Field label="Skupina" htmlFor="eq-category" required error={err("category")}>
              <Select id="eq-category" value={form.category_id}
                onChange={(value) => setField("category_id", "category", value)}
                allLabel="Vyberte skupinu"
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
            </Field>
            <Field label="Počet kusů" htmlFor="eq-units" required error={err("units")}
              hint={`Každý kus dostane vlastní inventární číslo a QR štítek (max ${MAX_UNITS_PER_CREATE}).`}>
              <Input id="eq-units" type="text" inputMode="numeric" value={unitsText}
                onChange={(e) => { setUnitsText(e.target.value); clearError("units"); }}
                className="tabular-nums" />
            </Field>
            {selectedCategory ? (
              <div className="sm:col-span-2">
                <EquipmentResponsibleEditor
                  key={form.category_id}
                  categoryId={selectedCategory.id}
                  categoryName={selectedCategory.name}
                  currentUserId={selectedCategory.responsible_user_id ?? null}
                  currentPerson={selectedCategory.users_responsible ?? null}
                  canEdit={false}
                  layout="field"
                />
              </div>
            ) : null}
            <Field label="Značka" htmlFor="eq-brand" error={err("brand")}>
              <Input id="eq-brand" type="text" maxLength={100} value={form.brand}
                onChange={(e) => setField("brand", "brand", e.target.value)} />
            </Field>
            <Field label="Model" htmlFor="eq-model" error={err("model")}>
              <Input id="eq-model" type="text" maxLength={100} value={form.model}
                onChange={(e) => setField("model", "model", e.target.value)} />
            </Field>
            {multi ? (
              <FormFieldset legend="Sériová čísla kusů (nepovinná)" dashed className="sm:col-span-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  {Array.from({ length: unitCount }, (_, i) => (
                    <div key={i} className="flex min-w-0 flex-col gap-1">
                      <Label htmlFor={`eq-serial-${i}`} className="font-normal text-[var(--mj-ink-muted)]">
                        Kus {i + 1}
                      </Label>
                      <Input id={`eq-serial-${i}`} type="text" maxLength={100} value={serials[i] ?? ""}
                        onChange={(e) => {
                          const next = [...serials];
                          next[i] = e.target.value;
                          setSerials(next);
                          clearError("serials");
                        }}
                        className="font-mono"
                        invalid={i === 0 && Boolean(err("serials"))}
                        {...(i === 0 ? errorProps("serials") : {})} />
                    </div>
                  ))}
                </div>
                {err("serials") ? <div className="mt-2">{errorNode("serials")}</div> : null}
              </FormFieldset>
            ) : (
              <Field label="Sériové číslo" htmlFor="eq-serial-0" error={err("serials")}>
                <Input id="eq-serial-0" type="text" maxLength={100} value={serials[0] ?? ""}
                  onChange={(e) => {
                    setSerials((prev) => [e.target.value, ...prev.slice(1)]);
                    clearError("serials");
                  }} />
              </Field>
            )}
          </div>
        </FormSection>

        <FormSection title="Umístění a podrobnosti">
          <div className={FIELD_GRID}>
            <Field label="Místnost" htmlFor="eq-room" error={err("room")}>
              <Select id="eq-room" value={form.room_id}
                onChange={(value) => setField("room_id", "room", value)}
                allLabel="— Bez místnosti —"
                options={rooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))} />
            </Field>
            <Field label="Záruka do" htmlFor="eq-warranty" error={err("warranty")}>
              <DateInput key={`warranty-${resetKey}`} value={form.warranty_until}
                onChange={(iso) => setField("warranty_until", "warranty", iso)} />
            </Field>
            <Field label="Popis" htmlFor="eq-description" error={err("description")} className="sm:col-span-2">
              <Textarea id="eq-description" rows={3} maxLength={5000} value={form.description}
                onChange={(e) => setField("description", "description", e.target.value)} />
            </Field>
            <Field label="Poznámky" htmlFor="eq-notes" error={err("notes")} className="sm:col-span-2">
              <Textarea id="eq-notes" rows={2} maxLength={5000} value={form.notes}
                onChange={(e) => setField("notes", "notes", e.target.value)} className="min-h-[64px]" />
            </Field>
          </div>
        </FormSection>

        <FormActions>
          <ButtonLink href="/equipment?scope=all" variant="ghost">
            Zrušit
          </ButtonLink>
          <Button type="submit" variant="primary" disabled={loading} aria-busy={loading || undefined}>
            {loading ? "Ukládám…" : multi ? `Zařadit ${unitsLabel(unitCount)}` : "Zařadit"}
          </Button>
        </FormActions>
      </form>
    </div>
  );
}
