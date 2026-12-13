"use client";

import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Send, Check, X, ChevronDown, CheckCircle2, ArrowRightLeft, Undo2, CircleAlert } from "lucide-react";
import { requestStatusTone } from "./_components/status-tone";
import { Badge } from "./_components/ui/Badge";
import { Button } from "./_components/ui/Button";
import { Label, Textarea } from "./_components/ui/Field";
import { Select } from "./_components/ui/Select";

const STATUS_LABELS: Record<string, string> = {
  nov_: "Nový",
  cek_na_schv_len_: "Čeká na schválení",
  schv_leno: "Schváleno",
  zam_tnuto: "Zamítnuto",
  odlo_eno: "Odloženo",
  vy__zeno: "Vyřízeno",
};

/** Rámeček rozbaleného detailu (stanoviska, historie) a jeho popisek. */
const NOTE = "mt-2 rounded-[var(--mj-radius-md)] bg-[var(--mj-surface-sunken)] p-2 [overflow-wrap:anywhere]";
const NOTE_LABEL = "m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]";

/** Vložený formulář akce (předání, přeřazení, vrácení, schválení) a jeho nadpis. */
const FORM_BOX =
  "flex flex-col gap-3 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] p-4";
const FORM_TITLE = "m-0 text-[14px] leading-5 font-bold text-[var(--mj-ink)]";

const PRIORITY_LABELS: Record<string, string> = {
  n_zk_: "Nízká",
  st_edn_: "Střední",
  vysok_: "Vysoká",
};

type WorkflowLogEntry = {
  id: number;
  action: string;
  comment: string | null;
  created_at: string;
  users_actor: { id: number; first_name: string; last_name: string } | null;
  users_from: { id: number; first_name: string; last_name: string } | null;
  users_to: { id: number; first_name: string; last_name: string } | null;
};

type Request = {
  id: number;
  requester_name: string;
  requester_email: string;
  equipment_type: string;
  description: string;
  priority: string;
  status: string;
  it_response: string | null;
  admin_response: string | null;
  created_at: string;
  it_response_at: string | null;
  approval_requested_at: string | null;
  users_it: { id: number; first_name: string; last_name: string } | null;
  users_approval: { id: number; first_name: string; last_name: string } | null;
  approval_requested_to: number | null;
};

type Member = { id: number; first_name: string; last_name: string; email: string };

export function EquipmentRequestsTab() {
  const searchParams = useSearchParams();
  const highlightId = searchParams?.get("id") ? parseInt(searchParams.get("id")!, 10) : null;
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const scrolledRef = useRef(false);

  const [requests, setRequests] = useState<Request[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [inIT, setInIT] = useState(false);
  const [vedeniMembers, setVedeniMembers] = useState<Member[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [itForm, setItForm] = useState<{
    id: number;
    response: string;
    approvalTo: number;
    hasExistingResponse?: boolean;
  } | null>(null);
  const [approveForm, setApproveForm] = useState<{ id: number; action: "approve" | "reject"; response: string } | null>(null);
  const [rerouteForm, setRerouteForm] = useState<{ id: number; approvalTo: number; comment: string } | null>(null);
  const [returnForm, setReturnForm] = useState<{ id: number; comment: string } | null>(null);
  const [workflowLogs, setWorkflowLogs] = useState<Record<number, WorkflowLogEntry[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const safeJson = async (r: Response) => {
    const text = await r.text();
    if (!text?.trim()) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  };

  const fetchRequests = () => {
    setLoading(true);
    const params = statusFilter !== "all" ? `?status=${statusFilter}` : "";
    fetch(`/api/equipment/requests${params}`)
      .then((r) => safeJson(r))
      .then((data) => {
        setRequests(data.requests ?? []);
      })
      .catch(() => setRequests([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchRequests();
  }, [statusFilter]);

  useEffect(() => {
    fetch("/api/equipment/requests/context")
      .then((r) => safeJson(r))
      .then((data) => {
        setCurrentUserId(data?.userId ?? null);
        setIsAdmin(!!data?.isAdmin);
        setInIT(!!data?.inIT);
        setVedeniMembers(data?.vedeniMembers ?? []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!highlightId || loading || scrolledRef.current) return;
    if (!requests.some((r) => r.id === highlightId)) return;
    setExpandedId(highlightId);
    const t = setTimeout(() => {
      const el = cardRefs.current[highlightId];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        scrolledRef.current = true;
      }
    }, 100);
    return () => clearTimeout(t);
  }, [highlightId, loading, requests]);

  useEffect(() => {
    if (expandedId == null) return;
    fetch(`/api/equipment/requests/${expandedId}`)
      .then((r) => safeJson(r))
      .then((data) => {
        if (data.request?.workflow_log) {
          setWorkflowLogs((prev) => ({
            ...prev,
            [expandedId]: data.request.workflow_log,
          }));
        }
      })
      .catch(() => {});
  }, [expandedId]);

  const handleItSubmit = async () => {
    if (!itForm) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/requests/${itForm.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          it_response: itForm.response,
          approval_requested_to: itForm.approvalTo,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setError(data.error ?? "Chyba při odesílání");
        return;
      }
      setItForm(null);
      setExpandedId(null);
      setWorkflowLogs((prev) => {
        const next = { ...prev };
        delete next[itForm.id];
        return next;
      });
      fetchRequests();
    } catch {
      setError("Chyba při odesílání");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolve = async (requestId: number) => {
    if (!confirm("Označit požadavek jako vyřízený? Žadateli bude odeslán e-mail.")) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/requests/${requestId}/resolve`, {
        method: "PATCH",
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setError(data.error ?? "Chyba při označování");
        return;
      }
      fetchRequests();
    } catch {
      setError("Chyba při označování");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRerouteSubmit = async () => {
    if (!rerouteForm) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/requests/${rerouteForm.id}/reroute`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign",
          approval_requested_to: rerouteForm.approvalTo,
          comment: rerouteForm.comment.trim() || undefined,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setError(data.error ?? "Chyba při přeřazení");
        return;
      }
      setRerouteForm(null);
      setExpandedId(null);
      setWorkflowLogs((prev) => {
        const next = { ...prev };
        delete next[rerouteForm.id];
        return next;
      });
      fetchRequests();
    } catch {
      setError("Chyba při přeřazení");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnSubmit = async () => {
    if (!returnForm) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/requests/${returnForm.id}/reroute`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "return_to_it",
          comment: returnForm.comment,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setError(data.error ?? "Chyba při vrácení IT");
        return;
      }
      setReturnForm(null);
      setExpandedId(null);
      setWorkflowLogs((prev) => {
        const next = { ...prev };
        delete next[returnForm.id];
        return next;
      });
      fetchRequests();
    } catch {
      setError("Chyba při vrácení IT");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveSubmit = async () => {
    if (!approveForm) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/requests/${approveForm.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: approveForm.action,
          admin_response: approveForm.response || undefined,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setError(data.error ?? "Chyba při odesílání");
        return;
      }
      setApproveForm(null);
      setExpandedId(null);
      fetchRequests();
    } catch {
      setError("Chyba při odesílání");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (s: string | null) =>
    s ? new Date(s).toLocaleDateString("cs-CZ", { dateStyle: "short" }) : "-";

  const formatWorkflowEntry = (entry: WorkflowLogEntry) => {
    const actor = entry.users_actor
      ? `${entry.users_actor.first_name} ${entry.users_actor.last_name}`
      : "?";
    if (entry.action === "reassign") {
      const from = entry.users_from
        ? `${entry.users_from.first_name} ${entry.users_from.last_name}`
        : "?";
      const to = entry.users_to
        ? `${entry.users_to.first_name} ${entry.users_to.last_name}`
        : "?";
      return `${actor} přeřadil z ${from} na ${to}${entry.comment ? ` – ${entry.comment}` : ""}`;
    }
    if (entry.action === "return_to_it") {
      return `${actor} vrátil IT${entry.comment ? ` – ${entry.comment}` : ""}`;
    }
    return actor;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 text-[13px] leading-[18px] font-bold text-[var(--mj-ink-muted)]">
          <span aria-hidden="true">Filtr:</span>
          <div className="w-56 font-normal">
            <Select
              aria-label="Filtr"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "all", label: "Všechny" },
                { value: "nov_", label: "Nové" },
                { value: "cek_na_schv_len_", label: "Čekající na schválení" },
                { value: "schv_leno", label: "Schválené" },
                { value: "zam_tnuto", label: "Zamítnuté" },
                { value: "odlo_eno", label: "Odložené" },
                { value: "vy__zeno", label: "Vyřízené" },
              ]}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-danger)] bg-[var(--mj-danger-soft)] px-4 py-3 text-[14px] leading-5 text-[var(--mj-ink)]">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--mj-danger)]" aria-hidden />
          <span className="min-w-0">{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-[var(--mj-ink-muted)]">Načítání…</div>
      ) : requests.length === 0 ? (
        <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-12 text-center text-[var(--mj-ink-muted)]">
          Žádné požadavky
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {requests.map((r) => {
            const canForwardToApproval = r.status === "nov_" && inIT && vedeniMembers.length > 0;
            // IT / admin smí rozhodnout přímo ve stavu "Nový" (bez předání vedení).
            const canDirectApprove = r.status === "nov_" && inIT;
            const canApprove =
              canDirectApprove ||
              (r.status === "cek_na_schv_len_" &&
                (isAdmin || r.approval_requested_to === currentUserId));
            const canReroute =
              r.status === "cek_na_schv_len_" &&
              (inIT || isAdmin || r.approval_requested_to === currentUserId);
            const canReturnToIT =
              r.status === "cek_na_schv_len_" &&
              (isAdmin || r.approval_requested_to === currentUserId);
            const canResolve = r.status === "schv_leno" && inIT;
            const hasQuickActions =
              canForwardToApproval || canApprove || canResolve || canReroute || canReturnToIT;
            const isHighlighted = highlightId === r.id;
            const rerouteCandidates = vedeniMembers.filter(
              (m) => m.id !== r.approval_requested_to
            );

            const openItForm = () => {
              setExpandedId(r.id);
              setApproveForm(null);
              setRerouteForm(null);
              setReturnForm(null);
              setItForm({
                id: r.id,
                response: r.it_response ?? "",
                approvalTo: vedeniMembers.length === 1 ? vedeniMembers[0].id : 0,
                hasExistingResponse: !!r.it_response,
              });
            };
            const openApproveForm = (action: "approve" | "reject") => {
              setExpandedId(r.id);
              setItForm(null);
              setRerouteForm(null);
              setReturnForm(null);
              setApproveForm({ id: r.id, action, response: "" });
            };
            const openRerouteForm = () => {
              setExpandedId(r.id);
              setItForm(null);
              setApproveForm(null);
              setReturnForm(null);
              setRerouteForm({
                id: r.id,
                approvalTo: rerouteCandidates.length === 1 ? rerouteCandidates[0]!.id : 0,
                comment: "",
              });
            };
            const openReturnForm = () => {
              setExpandedId(r.id);
              setItForm(null);
              setApproveForm(null);
              setRerouteForm(null);
              setReturnForm({ id: r.id, comment: "" });
            };

            return (
            <div
              key={r.id}
              ref={(el) => { cardRefs.current[r.id] = el; }}
              data-highlighted={isHighlighted ? "true" : undefined}
              className={`flex min-w-0 flex-col overflow-hidden rounded-[var(--mj-radius-lg)] border bg-[var(--mj-surface-raised)] ${
                isHighlighted
                  ? "border-[color:var(--mj-info)] ring-2 ring-[color:var(--mj-info-soft)]"
                  : "border-[color:var(--mj-line)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] px-4 py-3">
                <span className="font-bold tabular-nums text-[var(--mj-ink)]">#{r.id}</span>
                <Badge tone={requestStatusTone(r.status)}>{STATUS_LABELS[r.status] ?? r.status}</Badge>
              </div>
              <div className="flex flex-col gap-2 p-4 text-[14px] leading-5">
                <p className="m-0 [overflow-wrap:anywhere]">
                  <span className="text-[var(--mj-ink-muted)]">Žadatel:</span> {r.requester_name}
                </p>
                <p className="m-0 [overflow-wrap:anywhere]">
                  <span className="text-[var(--mj-ink-muted)]">Typ:</span> {r.equipment_type}
                </p>
                <p className="m-0">
                  <span className="text-[var(--mj-ink-muted)]">Priorita:</span>{" "}
                  {PRIORITY_LABELS[r.priority] ?? r.priority}
                </p>
                <p className="m-0 line-clamp-2 text-[var(--mj-ink-muted)] [overflow-wrap:anywhere]">{r.description}</p>
                <p className="m-0 text-[12px] leading-4 tabular-nums text-[var(--mj-ink-muted)]">{formatDate(r.created_at)}</p>
              </div>
              <div className="border-t border-[color:var(--mj-line)] px-4 py-2 text-[14px] leading-5 text-[var(--mj-ink-muted)]">
                {r.it_response && (
                  <p className="m-0">
                    IT: {r.users_it ? `${r.users_it.first_name} ${r.users_it.last_name}` : ""} –{" "}
                    {formatDate(r.it_response_at)}
                  </p>
                )}
                {r.approval_requested_to && r.users_approval && (
                  <p className="m-0">
                    Odesláno: {r.users_approval.first_name} {r.users_approval.last_name}
                  </p>
                )}
              </div>

              {hasQuickActions && (
                <div className="flex flex-wrap gap-2 border-t border-[color:var(--mj-line)] px-3 py-2">
                  {canForwardToApproval && (
                    <Button
                      size="sm"
                      onClick={openItForm}
                      title="Napsat stanovisko IT a odeslat ke schválení vedení"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden />
                      Předat vedení
                    </Button>
                  )}
                  {canApprove && (
                    <>
                      <Button size="sm" onClick={() => openApproveForm("approve")}>
                        <Check className="h-3.5 w-3.5" aria-hidden />
                        Schválit
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => openApproveForm("reject")}>
                        <X className="h-3.5 w-3.5" aria-hidden />
                        Zamítnout
                      </Button>
                    </>
                  )}
                  {canReroute && rerouteCandidates.length > 0 && (
                    <Button
                      size="sm"
                      onClick={openRerouteForm}
                      title="Přeřadit požadavek jinému schvalovateli z vedení"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden />
                      Přeřadit
                    </Button>
                  )}
                  {canReturnToIT && (
                    <Button
                      size="sm"
                      onClick={openReturnForm}
                      title="Vrátit požadavek IT k přeřazení schvalovatele"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden />
                      Vrátit IT
                    </Button>
                  )}
                  {canResolve && (
                    <Button
                      size="sm"
                      onClick={() => handleResolve(r.id)}
                      disabled={submitting}
                      title="Technika dodána/předána žadateli"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      Vyřízeno
                    </Button>
                  )}
                </div>
              )}

              <div className="mt-auto border-t border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] p-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-[var(--mj-ink-muted)] hover:text-[var(--mj-ink)]"
                  aria-expanded={expandedId === r.id}
                  onClick={() =>
                    setExpandedId(expandedId === r.id ? null : r.id)
                  }
                >
                  <ChevronDown
                    className={`h-4 w-4 transition-transform motion-reduce:transition-none ${expandedId === r.id ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                  {expandedId === r.id ? "Skrýt" : "Detail a akce"}
                </Button>
              </div>
              {expandedId === r.id && (
                <div className="flex flex-col gap-4 border-t border-[color:var(--mj-line)] p-4">
                  <div className="text-[14px] leading-5 text-[var(--mj-ink)]">
                    <p className="m-0 font-bold [overflow-wrap:anywhere]">{r.description}</p>
                    {r.it_response && (
                      <div className={NOTE}>
                        <p className={NOTE_LABEL}>Stanovisko IT:</p>
                        <p className="m-0">{r.it_response}</p>
                      </div>
                    )}
                    {r.admin_response && (
                      <div className={NOTE}>
                        <p className={NOTE_LABEL}>Stanovisko vedení:</p>
                        <p className="m-0">{r.admin_response}</p>
                      </div>
                    )}
                    {(workflowLogs[r.id]?.length ?? 0) > 0 && (
                      <div className={`${NOTE} flex flex-col gap-1`}>
                        <p className={NOTE_LABEL}>Historie přesměrování:</p>
                        {workflowLogs[r.id]!.map((entry) => (
                          <p key={entry.id} className="m-0 text-[12px] leading-4 text-[var(--mj-ink)]">
                            {formatDate(entry.created_at)} – {formatWorkflowEntry(entry)}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {r.status === "nov_" && inIT && !itForm && !approveForm && !rerouteForm && !returnForm && (
                    <div>
                      {vedeniMembers.length === 0 ? (
                        <p className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-warning)]">
                          Oddělení „Vedení“ nemá žádné členy. Přidejte uživatele do oddělení.
                        </p>
                      ) : (
                      <Button
                        onClick={() =>
                          setItForm({
                            id: r.id,
                            response: r.it_response ?? "",
                            approvalTo:
                              vedeniMembers.length === 1
                                ? vedeniMembers[0]!.id
                                : 0,
                            hasExistingResponse: !!r.it_response,
                          })
                        }
                      >
                        <Send className="h-4 w-4" aria-hidden />
                        Předat vedení
                      </Button>
                      )}
                    </div>
                  )}

                  {itForm?.id === r.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleItSubmit();
                      }}
                      className={FORM_BOX}
                    >
                      <p className={FORM_TITLE}>
                        {itForm.hasExistingResponse
                          ? "Opětovné odeslání vedení"
                          : "Stanovisko IT a odeslání vedení"}
                      </p>
                      <Textarea
                        value={itForm.response}
                        onChange={(e) =>
                          setItForm((f) => f && { ...f, response: e.target.value })
                        }
                        placeholder={
                          itForm.hasExistingResponse
                            ? "Upravit stanovisko IT (volitelné)…"
                            : "Stanovisko IT…"
                        }
                        rows={3}
                        required={!itForm.hasExistingResponse}
                      />
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor={`req-approval-${itForm.id}`} required>
                          Komu z vedení posílat ke schválení
                        </Label>
                        {/* Volba 0 = nevybráno (jen zástupný text); chybu ukazuje hláška níže, odeslání brání tlačítko. */}
                        <Select
                          id={`req-approval-${itForm.id}`}
                          value={itForm.approvalTo === 0 ? "" : String(itForm.approvalTo)}
                          onChange={(value) =>
                            setItForm((f) =>
                              f ? { ...f, approvalTo: parseInt(value, 10) } : null
                            )
                          }
                          invalid={itForm.approvalTo === 0}
                          aria-required
                          aria-describedby={itForm.approvalTo === 0 ? `req-approval-${itForm.id}-error` : undefined}
                          placeholder="— Vyberte schvalovatele —"
                          options={vedeniMembers.map((m) => ({
                            value: String(m.id),
                            label: `${m.first_name} ${m.last_name}${m.email ? ` (${m.email})` : ""}`,
                          }))}
                        />
                        {itForm.approvalTo === 0 && (
                          <p id={`req-approval-${itForm.id}-error`} className="m-0 text-[12px] leading-4 text-[var(--mj-danger)]">
                            Vyberte konkrétní osobu z oddělení Vedení.
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={
                            submitting ||
                            (!itForm.hasExistingResponse && !itForm.response.trim()) ||
                            !itForm.approvalTo
                          }
                        >
                          Odeslat
                        </Button>
                        <Button onClick={() => setItForm(null)}>Zrušit</Button>
                      </div>
                    </form>
                  )}

                  {((r.status === "nov_" && inIT) ||
                    (r.status === "cek_na_schv_len_" &&
                      (isAdmin || r.approval_requested_to === currentUserId))) &&
                    !approveForm &&
                    !itForm &&
                    !rerouteForm &&
                    !returnForm && (
                      <div className="flex gap-2">
                        <Button
                          onClick={() =>
                            setApproveForm({
                              id: r.id,
                              action: "approve",
                              response: "",
                            })
                          }
                        >
                          <Check className="h-4 w-4" aria-hidden />
                          Schválit
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() =>
                            setApproveForm({
                              id: r.id,
                              action: "reject",
                              response: "",
                            })
                          }
                        >
                          <X className="h-4 w-4" aria-hidden />
                          Zamítnout
                        </Button>
                      </div>
                    )}

                  {canReroute && rerouteCandidates.length > 0 && !rerouteForm && !itForm && !approveForm && !returnForm && (
                    <Button className="self-start" onClick={openRerouteForm}>
                      <ArrowRightLeft className="h-4 w-4" aria-hidden />
                      Přeřadit jinému schvalovateli
                    </Button>
                  )}

                  {canReturnToIT && !returnForm && !itForm && !approveForm && !rerouteForm && (
                    <Button className="self-start" onClick={openReturnForm}>
                      <Undo2 className="h-4 w-4" aria-hidden />
                      Vrátit IT
                    </Button>
                  )}

                  {rerouteForm?.id === r.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleRerouteSubmit();
                      }}
                      className={FORM_BOX}
                    >
                      <p className={FORM_TITLE}>
                        Přeřazení schvalovatele
                      </p>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor={`req-reroute-${rerouteForm.id}`} required>
                          Nový schvalovatel z vedení
                        </Label>
                        {/* Volba 0 = nevybráno (jen zástupný text); odeslání brání tlačítko. */}
                        <Select
                          id={`req-reroute-${rerouteForm.id}`}
                          value={rerouteForm.approvalTo === 0 ? "" : String(rerouteForm.approvalTo)}
                          onChange={(value) =>
                            setRerouteForm((f) =>
                              f ? { ...f, approvalTo: parseInt(value, 10) } : null
                            )
                          }
                          invalid={rerouteForm.approvalTo === 0}
                          aria-required
                          placeholder="— Vyberte schvalovatele —"
                          options={rerouteCandidates.map((m) => ({
                            value: String(m.id),
                            label: `${m.first_name} ${m.last_name}${m.email ? ` (${m.email})` : ""}`,
                          }))}
                        />
                      </div>
                      <Textarea
                        value={rerouteForm.comment}
                        onChange={(e) =>
                          setRerouteForm((f) => f && { ...f, comment: e.target.value })
                        }
                        placeholder="Vyjádření (volitelné)…"
                        rows={2}
                        className="min-h-0"
                      />
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={submitting || !rerouteForm.approvalTo}
                        >
                          Přeřadit
                        </Button>
                        <Button onClick={() => setRerouteForm(null)}>Zrušit</Button>
                      </div>
                    </form>
                  )}

                  {returnForm?.id === r.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleReturnSubmit();
                      }}
                      className={FORM_BOX}
                    >
                      <p className={FORM_TITLE}>
                        Vrácení požadavku IT
                      </p>
                      <Textarea
                        value={returnForm.comment}
                        onChange={(e) =>
                          setReturnForm((f) => f && { ...f, comment: e.target.value })
                        }
                        placeholder="Důvod / pokyn pro IT (např. přiřaďte jinému schvalovateli)…"
                        rows={3}
                        required
                      />
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={submitting || !returnForm.comment.trim()}
                        >
                          Vrátit IT
                        </Button>
                        <Button onClick={() => setReturnForm(null)}>Zrušit</Button>
                      </div>
                    </form>
                  )}

                  {approveForm?.id === r.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleApproveSubmit();
                      }}
                      className={FORM_BOX}
                    >
                      <p className={FORM_TITLE}>
                        {approveForm.action === "approve" ? "Schválení" : "Zamítnutí"}
                      </p>
                      <Textarea
                        value={approveForm.response}
                        onChange={(e) =>
                          setApproveForm((f) =>
                            f ? { ...f, response: e.target.value } : null
                          )
                        }
                        placeholder="Stanovisko vedení (volitelné)"
                        rows={2}
                        className="min-h-0"
                      />
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          variant={approveForm.action === "approve" ? "primary" : "danger"}
                          disabled={submitting}
                        >
                          {approveForm.action === "approve" ? "Schválit" : "Zamítnout"}
                        </Button>
                        <Button onClick={() => setApproveForm(null)}>Zrušit</Button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
