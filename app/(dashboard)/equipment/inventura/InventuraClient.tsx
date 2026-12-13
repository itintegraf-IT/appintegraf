"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  EQUIPMENT_MANUAL_CODE_HINT,
  EQUIPMENT_MANUAL_CODE_PLACEHOLDER,
} from "../_components/EquipmentCodeBadge";
import { DIALOG_TOUCH, EquipmentDialog } from "../_components/EquipmentDialog";
import { Alert, type AlertTone } from "../_components/ui/Alert";
import { Badge } from "../_components/ui/Badge";
import { Button, ButtonLink } from "../_components/ui/Button";
import { Field, Input, Label } from "../_components/ui/Field";
import { Select } from "../_components/ui/Select";
import { TBody, TD, TH, THead, TR, Table } from "../_components/ui/Table";
import { InlineError } from "./[id]/FieldUi";
import { fieldFetch, fieldFetchErrorMessage } from "@/lib/equipment/field-fetch";
import { summarizeInventoryLines } from "@/lib/equipment/inventory-rules";
import {
  INVENTORY_SCOPE_LABELS,
  INVENTORY_STATUS_LABELS,
  inventoryLineLabel,
  itemsCountLabel,
  type StatusTone,
} from "@/lib/equipment/inventory-status";

type Inv = {
  id: number;
  name: string;
  status: string;
  scope_type: string;
  /** Inventura skupiny z inventarizace — má vlastní terénní obrazovku, ve starém seznamu se neukazuje. */
  campaign_id: number | null;
  _count: { lines: number };
};

/** Inventura skupiny z probíhající inventarizace (sekce „Moje inventury“). */
export type CampaignInventoryItem = {
  id: number;
  categoryName: string;
  campaignName: string;
  status: string;
  found: number;
  expected: number;
};
type Line = {
  id: number;
  line_status: string;
  equipment_items: { name: string; asset_tag: string | null };
};
type Detail = { id: number; name: string; status: string; lines: Line[] };
type Feedback = { tone: "success" | "error" | "info"; text: string } | null;

const LOAD_ERROR = "Inventuru se nepodařilo načíst. Zkontrolujte připojení a zkuste to znovu.";

/*
 * Vzhled (Task 14, vzor Main): hlavička stránky, karty s linkou (`--mj-line`, rohy 8 px), stavy jako štítky
 * sady, hlášení `Alert`, tabulka sady. Jediná červená hlavní akce je Spustit inventuru; tlačítka mají na
 * telefonu 44 px (`DIALOG_TOUCH`), od šířky sm velikost sady.
 */
const HEADING = "m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]";
const MUTED = "m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]";
const LIST =
  "m-0 list-none divide-y divide-[color:var(--mj-line)] overflow-hidden rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-0";
const FEEDBACK_TONE: Record<NonNullable<Feedback>["tone"], AlertTone> = { success: "success", error: "danger", info: "info" };

type Props = {
  /** Smí založit inventuru místnosti (správa evidence). */
  canManageRegister: boolean;
  /** Smí založit celofiremní inventuru (správce modulu). */
  canAdminister: boolean;
  /** Inventury skupin z inventarizace, do kterých smí uživatel zapisovat. */
  campaignInventories: CampaignInventoryItem[];
  /** Název probíhající inventarizace — během ní nejde založit starší inventuru skupiny ani celé firmy. */
  activeCampaignName: string | null;
};

function campaignStatusTone(status: string): StatusTone {
  if (status === "approved") return "success";
  if (status === "submitted") return "warning";
  return "neutral";
}

export function InventuraClient({ canManageRegister, canAdminister, campaignInventories, activeCampaignName }: Props) {
  const router = useRouter();
  /** Během inventarizace jde ve starém formuláři založit jen inventuru místnosti (správa evidence). */
  const campaignActive = activeCampaignName != null;
  const showCreateForm = !campaignActive || canManageRegister;
  const [list, setList] = useState<Inv[]>([]);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"room" | "category" | "all">(canManageRegister ? "room" : "category");
  const [cats, setCats] = useState<{ id: number; name: string }[]>([]);
  const [rooms, setRooms] = useState<{ id: number; name: string; code: string }[]>([]);
  const [scopeId, setScopeId] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [scanCode, setScanCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState("");
  /** Naposledy vyžádaná inventura — pozdní odpověď dříve vybrané inventury se zahodí. */
  const requestedIdRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const load = () => {
    fieldFetch("/api/equipment/inventories")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setList(Array.isArray(d) ? d.filter((inv: Inv) => inv.campaign_id == null) : []))
      .catch(() => setCreateError("Seznam inventur se nepodařilo načíst. Obnovte stránku."));
  };

  useEffect(() => {
    load();
    fetch("/api/equipment/categories?for=write")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setCats(Array.isArray(d) ? d : []))
      .catch(() => undefined);
    fetch("/api/equipment/rooms")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setRooms(Array.isArray(d) ? d : []))
      .catch(() => undefined);
  }, []);

  /** Načte detail. `silent` = obnovení po skenu (chybu hlásí volající). Vrací false při chybě. */
  const fetchDetail = async (id: number, silent = false): Promise<boolean> => {
    try {
      const res = await fieldFetch(`/api/equipment/inventories/${id}`);
      const data = await res.json().catch(() => ({}));
      if (requestedIdRef.current !== id) return true;
      if (!res.ok) {
        if (!silent) setDetailError(data.error ?? LOAD_ERROR);
        return false;
      }
      setDetail(data);
      setDetailError("");
      return true;
    } catch {
      if (!silent && requestedIdRef.current === id) setDetailError(LOAD_ERROR);
      return false;
    }
  };

  /** Výběr inventury: starý detail hned zmizí — sken ani uzavření nesmí jít na jinou, než je vidět. */
  const selectInventory = async (id: number, message: Feedback = null) => {
    requestedIdRef.current = id;
    setActiveId(id);
    setDetail(null);
    setDetailError("");
    setFeedback(message);
    setScanCode("");
    setDetailLoading(true);
    await fetchDetail(id);
    if (requestedIdRef.current === id) {
      setDetailLoading(false);
      requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: "start" }));
    }
  };

  const canCreate = scope === "all" || scopeId !== "";

  const create = async () => {
    if (!canCreate || creating) return;
    setCreating(true);
    setCreateError("");
    try {
      const res = await fieldFetch("/api/equipment/inventories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name || undefined, scope_type: scope, scope_id: scopeId || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.existingId && data.campaignInventory) {
        // Inventura skupiny z inventarizace má vlastní terénní obrazovku — starý sken by vracel 409.
        router.push(`/equipment/inventura/${data.existingId}`);
        return;
      }
      if (res.status === 409 && data.existingId) {
        await selectInventory(data.existingId, {
          tone: "info",
          text: "Pro tento rozsah už inventura probíhá — otevřeli jsme ji.",
        });
        return;
      }
      if (!res.ok) {
        setCreateError(data.error ?? "Inventuru se nepodařilo založit.");
        return;
      }
      load();
      await selectInventory(data.id);
    } catch (e) {
      setCreateError(fieldFetchErrorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  const scan = async () => {
    if (!detail || detail.status === "completed" || !scanCode.trim() || scanning) return;
    const id = detail.id;
    setScanning(true);
    try {
      const res = await fieldFetch(`/api/equipment/inventories/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "scan", code: scanCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ tone: "error", text: data.error ?? "Sken se nepodařilo uložit." });
        return;
      }
      const label = inventoryLineLabel(data.lineStatus, false).label;
      setFeedback({
        tone: "success",
        text: data.alreadyScanned ? `${data.name}: už naskenováno — ${label}` : `${data.name}: ${label}`,
      });
      setScanCode("");
      if (!(await fetchDetail(id, true))) {
        setFeedback({
          tone: "error",
          text: `${data.name}: sken je uložený, ale seznam se nepodařilo obnovit. Obnovte stránku.`,
        });
      }
    } catch (e) {
      setFeedback({ tone: "error", text: fieldFetchErrorMessage(e) });
    } finally {
      setScanning(false);
    }
  };

  const complete = async () => {
    if (!detail) return;
    const { id, name: closedName } = detail;
    setClosing(true);
    setCloseError("");
    try {
      const res = await fieldFetch(`/api/equipment/inventories/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCloseError(data.error ?? "Inventuru se nepodařilo uzavřít.");
        return;
      }
      // Server uzavření potvrdil — karta to ukáže hned, i kdyby obnovení seznamu selhalo.
      setDetail((prev) => (prev && prev.id === id ? { ...prev, status: "completed" } : prev));
      setCloseOpen(false);
      setFeedback({ tone: "success", text: `Inventura „${closedName}“ je uzavřená.` });
      load();
      if (!(await fetchDetail(id, true))) {
        setFeedback({
          tone: "success",
          text: `Inventura „${closedName}“ je uzavřená. Seznam se nepodařilo obnovit — obnovte stránku.`,
        });
      }
    } catch (e) {
      setCloseError(fieldFetchErrorMessage(e));
    } finally {
      setClosing(false);
    }
  };

  const completed = detail?.status === "completed";
  const summary = useMemo(() => summarizeInventoryLines(detail?.lines ?? []), [detail]);
  const shown = detail && detail.id === activeId ? detail : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">Inventura</h1>
          <p className="m-0 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">
            Seznam položek místnosti nebo skupiny — každou naskenujte.
          </p>
        </div>
        <ButtonLink href="/equipment" className={DIALOG_TOUCH}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Zpět
        </ButtonLink>
      </div>

      {campaignInventories.length > 0 ? (
        <section aria-labelledby="inv-mine-heading" className="flex flex-col gap-2">
          <h2 id="inv-mine-heading" className={HEADING}>
            Moje inventury
          </h2>
          <p className={MUTED}>
            Inventury skupin z probíhající inventarizace — skenování po místnostech, rozdíly a odevzdání.
          </p>
          <ul className={LIST}>
            {campaignInventories.map((inv) => (
              <li key={inv.id}>
                <Link
                  href={`/equipment/inventura/${inv.id}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-[var(--mj-ink)] no-underline hover:bg-[var(--mj-surface)]"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="block text-[14px] leading-5 font-bold break-words">{inv.categoryName}</span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[18px] text-[var(--mj-ink-muted)]">
                      <Badge tone={campaignStatusTone(inv.status)}>
                        {INVENTORY_STATUS_LABELS[inv.status] ?? "Neznámý stav"}
                      </Badge>
                      <span className="tabular-nums">
                        Nalezeno {inv.found} / {inv.expected}
                      </span>
                      {inv.campaignName ? <span>{inv.campaignName}</span> : null}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {campaignActive ? (
        // Statický popis situace, ne živé hlášení (dřív prostý odstavec bez role).
        <Alert tone="info" role="note">
          Probíhá inventarizace „{activeCampaignName}“ — inventury skupin se dělají v ní
          {campaignInventories.length > 0 ? " (Moje inventury výše)" : ""}. Inventuru skupiny ani celé firmy teď
          založit nejde{canManageRegister ? ", inventuru místnosti ano" : ""}.
        </Alert>
      ) : null}

      {showCreateForm ? (
        <div className="flex flex-col gap-3 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-5">
          <Field label="Název inventury" htmlFor="inv-name">
            <Input
              id="inv-name"
              className="max-sm:h-11"
              placeholder="např. Kancelář DTP – říjen"
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Rozsah" htmlFor="inv-scope">
            <Select
              id="inv-scope"
              value={scope}
              onChange={(value) => {
                setScope(value as typeof scope);
                setScopeId("");
              }}
              options={[
                ...(canManageRegister ? [{ value: "room", label: "Místnost" }] : []),
                ...(!campaignActive ? [{ value: "category", label: "Skupina" }] : []),
                ...(canAdminister && !campaignActive ? [{ value: "all", label: "Celá firma" }] : []),
              ]}
            />
          </Field>
          {scope === "category" ? (
            <Select
              aria-label="Skupina"
              value={scopeId}
              onChange={setScopeId}
              allLabel="— Vyberte skupinu —"
              options={cats.map((c) => ({ value: String(c.id), label: c.name }))}
            />
          ) : null}
          {scope === "room" ? (
            <Select
              aria-label="Místnost"
              value={scopeId}
              onChange={setScopeId}
              allLabel="— Vyberte místnost —"
              options={rooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
            />
          ) : null}
          <div>
            <Button
              variant="primary"
              className={DIALOG_TOUCH}
              onClick={() => void create()}
              disabled={!canCreate || creating}
             
            >
              {creating ? "Zakládám…" : "Spustit inventuru"}
            </Button>
          </div>
          {createError ? <Alert tone="danger">{createError}</Alert> : null}
        </div>
      ) : null}

      <ul className="m-0 flex list-none flex-col p-0 text-[14px] leading-5">
        {list.map((inv) => (
          <li key={inv.id}>
            <button
              type="button"
              aria-current={inv.id === activeId ? "true" : undefined}
              className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-left text-[var(--mj-primary-text)] hover:underline aria-[current=true]:font-bold sm:min-h-8"
              onClick={() => void selectInventory(inv.id)}
            >
              {inv.name} — {INVENTORY_STATUS_LABELS[inv.status] ?? "Neznámý stav"},{" "}
              {INVENTORY_SCOPE_LABELS[inv.scope_type] ?? "Rozsah"}, {itemsCountLabel(inv._count.lines)}
            </button>
          </li>
        ))}
      </ul>

      {detailError ? <Alert tone="danger">{detailError}</Alert> : null}

      {activeId !== null ? (
        <div ref={cardRef} className="scroll-mt-4">
          {shown ? (
            <div className="flex flex-col gap-4 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-5">
              <div className="flex flex-col gap-1">
                <h2 className={HEADING}>{shown.name}</h2>
                <p className={cn(MUTED, "tabular-nums")}>
                  {INVENTORY_STATUS_LABELS[shown.status] ?? "Neznámý stav"} · Nalezeno {summary.foundExpected} z{" "}
                  {summary.expected}
                  {summary.unexpected ? ` · evidováno jinde ${summary.unexpected}` : ""}
                  {summary.extra ? ` · navíc ${summary.extra}` : ""}
                </p>
              </div>

              {!completed ? (
                <form
                  className="flex flex-col gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void scan();
                  }}
                >
                  <Label htmlFor="inv-scan">Sken / ruční kód</Label>
                  <div className="flex gap-2">
                    <Input
                      id="inv-scan"
                      className="min-w-0 flex-1 font-mono max-sm:h-11"
                      placeholder={EQUIPMENT_MANUAL_CODE_PLACEHOLDER}
                      value={scanCode}
                      onChange={(e) => setScanCode(e.target.value)}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                    />
                    {/* Červená hlavní akce obrazovky je Spustit inventuru; sken je vedlejší tlačítko. */}
                    <Button type="submit" className={DIALOG_TOUCH} disabled={scanning}>
                      {scanning ? "Ukládám…" : "Sken"}
                    </Button>
                  </div>
                  <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                    {EQUIPMENT_MANUAL_CODE_HINT} Potvrďte Enterem.
                  </p>
                </form>
              ) : null}

              {feedback ? <Alert tone={FEEDBACK_TONE[feedback.tone]}>{feedback.text}</Alert> : null}

              <Table dense>
                <THead>
                  <TR>
                    <TH>Položka</TH>
                    <TH>Stav</TH>
                  </TR>
                </THead>
                <TBody>
                  {shown.lines.map((l) => {
                    const status = inventoryLineLabel(l.line_status, completed);
                    return (
                      <TR key={l.id}>
                        <TD>
                          {l.equipment_items.name}{" "}
                          <span className="font-mono text-[12px] text-[var(--mj-ink-muted)]">{l.equipment_items.asset_tag}</span>
                        </TD>
                        <TD>
                          <Badge tone={status.tone}>{status.label}</Badge>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>

              {!completed ? (
                <div className="border-t border-[color:var(--mj-line)] pt-4">
                  <Button
                    className={DIALOG_TOUCH}
                    onClick={() => {
                      setCloseError("");
                      setCloseOpen(true);
                    }}
                  >
                    Uzavřít inventuru…
                  </Button>
                </div>
              ) : null}
            </div>
          ) : detailLoading ? (
            <p
              role="status"
              className="m-0 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-4 text-[14px] leading-5 text-[var(--mj-ink-muted)]"
            >
              Načítám inventuru…
            </p>
          ) : null}
        </div>
      ) : null}

      <EquipmentDialog
        open={closeOpen && shown !== null}
        title={`Uzavřít inventuru „${shown?.name ?? ""}“?`}
        destructive
        confirmLabel="Uzavřít inventuru"
        busy={closing}
        onConfirm={() => void complete()}
        onCancel={() => setCloseOpen(false)}
      >
        <p className="m-0">
          Ze seznamu nalezeno {summary.foundExpected} z {summary.expected}.
          {summary.extra ? ` Navíc naskenováno: ${summary.extra}.` : ""}
        </p>
        <p className="m-0 mt-2">
          {summary.missing === 0 ? (
            "Všechny položky ze seznamu jsou naskenované."
          ) : (
            <>
              Bez skenu: {summary.missing} — po uzavření budou vedeny jako{" "}
              <strong className="text-[var(--mj-ink)]">Chybí</strong>.
            </>
          )}{" "}
          Uzavření nelze vrátit.
        </p>
        <InlineError text={closeError} className="mt-3" />
      </EquipmentDialog>
    </div>
  );
}
