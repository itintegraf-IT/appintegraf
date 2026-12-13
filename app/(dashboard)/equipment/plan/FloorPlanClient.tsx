"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Crosshair,
  Hand,
  List,
  MousePointer2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  centroidOfPolygon,
  defaultPlanColor,
  pointInPolygon,
  type PlanPoint,
  planFitScale,
  planMinScale,
} from "@/lib/equipment/floor-plan";
import { askSendEquipmentMovementNotify } from "@/lib/equipment/ask-send-notify";
import { cn } from "@/lib/utils";
import { Alert } from "../_components/ui/Alert";
import { Button, ButtonLink, buttonClasses } from "../_components/ui/Button";
import { Card } from "../_components/ui/Card";
import { Field, Input } from "../_components/ui/Field";
import { Segmented, segmentClasses } from "../_components/ui/Segmented";
import { Select } from "../_components/ui/Select";
import { assignPanelVariants } from "./assign-panel";
import { PLAN_COLOR_INPUT_FALLBACK, PLAN_DRAFT_COLOR, PLAN_LABEL_COLOR } from "./canvas-colors";

type PlanSummary = {
  id: number;
  name: string;
  floor_label: string;
  building: string | null;
  image_path: string;
  image_width: number | null;
  image_height: number | null;
  updated_at?: string;
  _count?: { rooms: number };
};

type RoomItem = {
  id: number;
  name: string;
  asset_tag: string | null;
  status: string | null;
  equipment_categories?: { name: string };
};

type PlanRoom = {
  id: number;
  name: string;
  code: string;
  floor_plan_id: number | null;
  polygon: PlanPoint[] | null;
  plan_color: string | null;
  _count?: { equipment_items: number };
  items?: RoomItem[];
};

type PlanDetail = PlanSummary & {
  rooms: PlanRoom[];
};

type Mode = "view" | "draw" | "pan";

/** Ikonové tlačítko lišty plánu (28 × 28 px); název nese `title` i `aria-label`. */
const ICON_BUTTON = "w-7 px-0";

/** Panel vedle plánu (karta sady se zhuštěným odsazením pro sloupec 320 px). */
const PANEL_BOX =
  "min-w-0 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-4 text-[var(--mj-ink)]";

/** Textový odkaz v panelu (ne hlavní akce): barva textu a podtržení, bez červené. */
const TEXT_LINK = "text-[var(--mj-ink)] underline underline-offset-2 hover:text-[var(--mj-ink-muted)]";

/** Výběr barvy místnosti na plánu (nativní `type="color"`, rámeček sady). */
const COLOR_INPUT =
  "box-border h-9 w-full cursor-pointer rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line-strong)] bg-[var(--mj-surface-raised)] p-1";

/** Výběr souboru půdorysu (nativní vstup, text sady). */
const FILE_INPUT = "text-[14px] leading-5 text-[var(--mj-ink)]";

export default function FloorPlanClient({
  canAdmin,
  canWrite,
}: {
  canAdmin: boolean;
  canWrite: boolean;
}) {
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [planId, setPlanId] = useState<number | null>(null);
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [mode, setMode] = useState<Mode>("view");
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [draft, setDraft] = useState<PlanPoint[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [roomItems, setRoomItems] = useState<RoomItem[]>([]);
  const [hoverRoomId, setHoverRoomId] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [newRoomForm, setNewRoomForm] = useState({ name: "", code: "", color: "" });
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [createPlanForm, setCreatePlanForm] = useState({
    name: "",
    floor_label: "1NP",
    building: "",
  });
  const [createFile, setCreateFile] = useState<File | null>(null);
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [assignTab, setAssignTab] = useState<"create" | "link">("create");
  const [linkRoomId, setLinkRoomId] = useState("");
  const [linkableRooms, setLinkableRooms] = useState<
    {
      id: number;
      name: string;
      code: string;
      building: string | null;
      floor: string | null;
      plan_color: string | null;
      polygon_json: string | null;
      floor_plan_id: number | null;
    }[]
  >([]);
  const [imageLoadError, setImageLoadError] = useState("");
  const [imageBust, setImageBust] = useState(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const panning = useRef(false);
  const panStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const spaceDown = useRef(false);

  const loadPlans = useCallback(async () => {
    const res = await fetch("/api/equipment/floor-plans");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Chyba načtení půdorysů");
      setPlans([]);
      return;
    }
    const list = Array.isArray(data) ? data : [];
    setPlans(list);
    setPlanId((prev) => prev ?? (list[0]?.id ?? null));
  }, []);

  const loadPlan = useCallback(async (id: number) => {
    const res = await fetch(`/api/equipment/floor-plans/${id}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Chyba načtení plánu");
      setPlan(null);
      return;
    }
    setPlan(data);
    setImageLoadError("");
    setError("");
  }, []);

  const cancelDraft = useCallback(() => {
    setDraft([]);
    setShowAssignPanel(false);
    setLinkRoomId("");
    setAssignTab("create");
    setMode("view");
  }, []);

  const finishShape = useCallback(() => {
    setShowAssignPanel(true);
    setAssignTab("create");
  }, []);

  const applyRoomToForm = useCallback(
    (room: { id: number; name: string; code: string; plan_color?: string | null }) => {
      setNewRoomForm({
        name: room.name,
        code: room.code,
        color: room.plan_color ?? defaultPlanColor(room.id),
      });
    },
    []
  );

  const linkRoomPreview = useMemo(() => {
    if (!linkRoomId) return null;
    return linkableRooms.find((r) => String(r.id) === linkRoomId) ?? null;
  }, [linkRoomId, linkableRooms]);

  const loadLinkableRooms = useCallback(async () => {
    const res = await fetch("/api/equipment/rooms?all=1");
    const data = await res.json().catch(() => []);
    if (!Array.isArray(data)) {
      setLinkableRooms([]);
      return;
    }
    setLinkableRooms(
      data.filter(
        (r: { polygon_json?: string | null; is_active?: boolean | null }) =>
          r.is_active !== false && !r.polygon_json
      )
    );
  }, []);

  useEffect(() => {
    if (showAssignPanel && canAdmin) void loadLinkableRooms();
  }, [showAssignPanel, canAdmin, loadLinkableRooms]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (planId != null) {
      setImageLoadError("");
      void loadPlan(planId);
    }
  }, [planId, loadPlan]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceDown.current = true;
        if (e.target instanceof HTMLElement) {
          const tag = e.target.tagName;
          if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
            e.preventDefault();
          }
        }
      }
      if (e.key === "Escape") {
        cancelDraft();
      }
      if (e.key === "Enter") {
        const tag =
          e.target instanceof HTMLElement ? e.target.tagName : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") {
          return;
        }
        if (draft.length >= 3 && !showAssignPanel) {
          e.preventDefault();
          finishShape();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [cancelDraft, draft.length, finishShape, showAssignPanel]);

  const selectedRoom = useMemo(
    () => plan?.rooms.find((r) => r.id === selectedRoomId) ?? null,
    [plan, selectedRoomId]
  );
  const hoverRoom = useMemo(
    () => plan?.rooms.find((r) => r.id === hoverRoomId) ?? null,
    [plan, hoverRoomId]
  );
  const hoverItems = hoverRoom?.items ?? [];

  useEffect(() => {
    if (!selectedRoomId) {
      setRoomItems([]);
      return;
    }
    const fromPlan = plan?.rooms.find((r) => r.id === selectedRoomId);
    if (fromPlan) {
      applyRoomToForm(fromPlan);
    }
    fetch(`/api/equipment/rooms/${selectedRoomId}`)
      .then((r) => r.json())
      .then((d) => {
        setRoomItems(Array.isArray(d.items) ? d.items : []);
        if (d?.id && d.name && d.code) {
          applyRoomToForm({
            id: d.id,
            name: d.name,
            code: d.code,
            plan_color: d.plan_color,
          });
        }
      })
      .catch(() => setRoomItems([]));
  }, [selectedRoomId, plan?.rooms, applyRoomToForm]);

  const imgNatural = {
    w: plan?.image_width || imgRef.current?.naturalWidth || 1200,
    h: plan?.image_height || imgRef.current?.naturalHeight || 800,
  };

  /** Přizpůsobí zvětšení šířce okna (na telefonu je plánek jinak mnohem širší než displej). */
  const fitToWidth = (imageWidth: number) => {
    const vp = viewportRef.current;
    if (!vp || !imageWidth) return;
    setScale(planFitScale(vp.clientWidth, imageWidth));
    setOffset({ x: 0, y: 0 });
  };

  const toNorm = (clientX: number, clientY: number): PlanPoint | null => {
    const vp = viewportRef.current;
    if (!vp) return null;
    const rect = vp.getBoundingClientRect();
    const x = (clientX - rect.left - offset.x) / scale;
    const y = (clientY - rect.top - offset.y) / scale;
    if (x < 0 || y < 0 || x > imgNatural.w || y > imgNatural.h) return null;
    return { x: x / imgNatural.w, y: y / imgNatural.h };
  };

  const findRoomAt = (p: PlanPoint): PlanRoom | null => {
    if (!plan) return null;
    for (let i = plan.rooms.length - 1; i >= 0; i--) {
      const r = plan.rooms[i];
      if (r.polygon && pointInPolygon(p, r.polygon)) return r;
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || mode === "pan" || spaceDown.current) {
      panning.current = true;
      panStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
      (e.target as Element).setPointerCapture?.(e.pointerId);
      return;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (panning.current) {
      setOffset({
        x: panStart.current.ox + (e.clientX - panStart.current.x),
        y: panStart.current.oy + (e.clientY - panStart.current.y),
      });
      setHoverRoomId(null);
      setHoverPos(null);
      return;
    }
    const vp = viewportRef.current;
    const p = toNorm(e.clientX, e.clientY);
    if (!p || mode === "draw" || mode === "pan") {
      setHoverRoomId(null);
      setHoverPos(null);
      return;
    }
    const room = findRoomAt(p);
    setHoverRoomId(room?.id ?? null);
    if (room && vp) {
      const rect = vp.getBoundingClientRect();
      setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else {
      setHoverPos(null);
    }
  };

  const onPointerUp = () => {
    panning.current = false;
  };

  const onClick = (e: React.MouseEvent) => {
    if (mode === "pan" || spaceDown.current) return;
    const p = toNorm(e.clientX, e.clientY);
    if (!p) return;

    if (mode === "draw" && !showAssignPanel) {
      // Dvojklik blízko prvního bodu = dokončit tvar
      if (draft.length >= 3 && e.detail === 2) {
        const first = draft[0];
        const dist = Math.hypot(p.x - first.x, p.y - first.y);
        if (dist < 0.03) {
          finishShape();
          return;
        }
      }
      setDraft((d) => {
        const next = [...d, p];
        // Auto-nabídnout dokončení vizuálně přes toolbar; panel až po Dokončit
        return next;
      });
      return;
    }

    // Klik na neuložený draft polygon → otevřít panel přiřazení
    if (draft.length >= 3 && pointInPolygon(p, draft)) {
      setShowAssignPanel(true);
      return;
    }

    const room = findRoomAt(p);
    setSelectedRoomId(room?.id ?? null);
    if (room) {
      applyRoomToForm(room);
    }
  };

  /** Nejmenší zvětšení pro aktuální okno — velmi široký plánek musí jít oddálit, až se vejde. */
  const minScale = () => planMinScale(planFitScale(viewportRef.current?.clientWidth ?? 0, imgNatural.w));

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const min = minScale();
    setScale((s) => Math.min(4, Math.max(min, s * delta)));
  };

  const createPlan = async () => {
    if (!createFile) {
      setError("Vyberte PDF nebo obrázek půdorysu");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("name", createPlanForm.name || createPlanForm.floor_label);
      fd.append("floor_label", createPlanForm.floor_label);
      fd.append("building", createPlanForm.building);
      fd.append("file", createFile);
      const res = await fetch("/api/equipment/floor-plans", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Chyba vytvoření");
      setShowCreatePlan(false);
      setCreateFile(null);
      setCreatePlanForm({ name: "", floor_label: "1NP", building: "" });
      setOkMsg("Půdorys nahrán.");
      await loadPlans();
      setPlanId(data.id);
      setImageBust(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setSaving(false);
    }
  };

  const replaceImage = async (file: File | null) => {
    if (!file || !planId || !canAdmin) return;
    setSaving(true);
    setError("");
    setImageLoadError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/equipment/floor-plans/${planId}/image`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Chyba nahrání");
      setOkMsg("Obrázek plánu aktualizován.");
      setImageBust(Date.now());
      await loadPlan(planId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setSaving(false);
    }
  };

  const planImageSrc = planId
    ? `/api/equipment/floor-plans/${planId}/image?v=${imageBust || plan?.updated_at || planId}`
    : "";

  const saveNewRoom = async () => {
    if (!planId || draft.length < 3) return;
    const name = newRoomForm.name.trim();
    const code = newRoomForm.code.trim().toUpperCase();
    if (!name || !code) {
      setError("Vyplňte název a kód místnosti");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/equipment/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code,
          floor: plan?.floor_label,
          building: plan?.building,
          floor_plan_id: planId,
          polygon: draft,
          plan_color: newRoomForm.color || defaultPlanColor(code),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Chyba uložení místnosti");
      setDraft([]);
      setShowAssignPanel(false);
      setMode("view");
      setSelectedRoomId(data.id);
      setNewRoomForm({ name: "", code: "", color: "" });
      setOkMsg(`Místnost ${code} vytvořena na plánu.`);
      await loadPlan(planId);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setSaving(false);
    }
  };

  const linkExistingRoom = async () => {
    if (!planId || draft.length < 3) return;
    const id = parseInt(linkRoomId, 10);
    if (!Number.isFinite(id)) {
      setError("Vyberte existující místnost");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/rooms/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          floor_plan_id: planId,
          polygon: draft,
          plan_color: newRoomForm.color || defaultPlanColor(id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Chyba přiřazení");
      setDraft([]);
      setShowAssignPanel(false);
      setLinkRoomId("");
      setMode("view");
      setSelectedRoomId(id);
      applyRoomToForm({
        id: data.id ?? id,
        name: data.name ?? "",
        code: data.code ?? "",
        plan_color: data.plan_color,
      });
      setOkMsg(`Místnost ${data.code ?? id} přiřazena k polygonu.`);
      await loadPlan(planId);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setSaving(false);
    }
  };

  const updateSelectedRoom = async () => {
    if (!selectedRoomId || !planId) return;
    const name = newRoomForm.name.trim();
    const code = newRoomForm.code.trim().toUpperCase();
    if (!name || !code) {
      setError("Název a kód místnosti nemohou být prázdné.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/rooms/${selectedRoomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code,
          plan_color: newRoomForm.color || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Chyba uložení");
      setOkMsg("Místnost upravena.");
      await loadPlan(planId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setSaving(false);
    }
  };

  const replacePolygon = async () => {
    if (!selectedRoomId || !planId || draft.length < 3) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/rooms/${selectedRoomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          floor_plan_id: planId,
          polygon: draft,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Chyba polygonu");
      setDraft([]);
      setMode("view");
      setShowAssignPanel(false);
      setOkMsg("Tvar místnosti aktualizován.");
      await loadPlan(planId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setSaving(false);
    }
  };

  const clearPolygon = async () => {
    if (!selectedRoomId || !planId) return;
    if (!confirm("Odebrat místnost z plánu (polygon)? Záznam místnosti zůstane.")) return;
    setSaving(true);
    try {
      await fetch(`/api/equipment/rooms/${selectedRoomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ polygon: null, floor_plan_id: null }),
      });
      setSelectedRoomId(null);
      await loadPlan(planId);
    } finally {
      setSaving(false);
    }
  };

  const transferToRoom = async (equipmentId: number, toRoomId: number) => {
    if (!canWrite) return;
    setError("");
    const notify = askSendEquipmentMovementNotify();
    const res = await fetch("/api/equipment/placement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        equipment_id: equipmentId,
        to_room_id: toRoomId,
        source: "manual",
        notes: "Přesun z půdorysu",
        notify,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Přesun se nepovedl");
      return;
    }
    setOkMsg("Majetek přesunut.");
    if (selectedRoomId) {
      const r = await fetch(`/api/equipment/rooms/${selectedRoomId}`);
      const d = await r.json();
      setRoomItems(Array.isArray(d.items) ? d.items : []);
    }
    if (planId) await loadPlan(planId);
  };

  const onDropOnCanvas = async (e: React.DragEvent) => {
    e.preventDefault();
    const equipmentId = parseInt(e.dataTransfer.getData("text/equipment-id") || "", 10);
    setDraggingItemId(null);
    if (!Number.isFinite(equipmentId)) return;
    const p = toNorm(e.clientX, e.clientY);
    if (!p) return;
    const room = findRoomAt(p);
    if (!room) {
      setError("Přetáhněte majetek na místnost na plánu.");
      return;
    }
    await transferToRoom(equipmentId, room.id);
    setSelectedRoomId(room.id);
  };

  /** Jediná primární akce panelu přiřazení: při nahrazení tvaru vybrané místnosti je to „Uložit jako nový tvar“. */
  const assignVariants = assignPanelVariants(Boolean(selectedRoomId && selectedRoom));

  const polyToSvg = (poly: PlanPoint[]) =>
    poly.map((p) => `${p.x * imgNatural.w},${p.y * imgNatural.h}`).join(" ");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-[28px] leading-9 font-extrabold text-[var(--mj-ink)]">Půdorys</h1>
          <p className="m-0 text-[15px] leading-[22px] text-[var(--mj-ink-muted)]">
            Interaktivní plán místností – kreslení, přiřazení a přesun majetku
          </p>
        </div>
        <ButtonLink href="/equipment/rooms">
          <List className="h-4 w-4" aria-hidden />
          Seznam místností
        </ButtonLink>
      </div>

      {error ? (
        <p role="alert" className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-danger)]">
          {error}
        </p>
      ) : null}
      {okMsg ? (
        <p role="status" className="m-0 text-[14px] leading-5 font-bold text-[var(--mj-success)]">
          {okMsg}{" "}
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 font-bold text-[var(--mj-ink)] underline underline-offset-2"
            onClick={() => setOkMsg("")}
          >
            OK
          </button>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {plans.length > 0 ? (
          <Segmented
            ariaLabel="Půdorysy"
            onSelect={(value) => {
              setPlanId(Number(value));
              setSelectedRoomId(null);
              setDraft([]);
              setScale(1);
              setOffset({ x: 0, y: 0 });
            }}
            items={plans.map((p) => ({
              value: String(p.id),
              label: `${p.floor_label} (${p._count?.rooms ?? 0})`,
              active: planId === p.id,
            }))}
          />
        ) : null}
        {canAdmin ? (
          <Button onClick={() => setShowCreatePlan(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Nahrát půdorys
          </Button>
        ) : null}
      </div>

      {showCreatePlan && canAdmin ? (
        <Card title="Nový půdorys (PDF / PNG / JPG)">
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Název" htmlFor="plan-create-name">
                <Input
                  placeholder="Název (např. Hlavní budova 1NP)"
                  value={createPlanForm.name}
                  onChange={(e) => setCreatePlanForm({ ...createPlanForm, name: e.target.value })}
                />
              </Field>
              <Field label="Patro" htmlFor="plan-create-floor">
                <Input
                  placeholder="Patro (1NP / 2NP)"
                  value={createPlanForm.floor_label}
                  onChange={(e) => setCreatePlanForm({ ...createPlanForm, floor_label: e.target.value })}
                />
              </Field>
              <Field label="Budova" htmlFor="plan-create-building">
                <Input
                  placeholder="Budova"
                  value={createPlanForm.building}
                  onChange={(e) => setCreatePlanForm({ ...createPlanForm, building: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Soubor půdorysu" htmlFor="plan-create-file">
              <input
                id="plan-create-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                className={FILE_INPUT}
                onChange={(e) => setCreateFile(e.target.files?.[0] ?? null)}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              {/* Jediná červená akce obrazovky: při otevřeném panelu přiřazení patří jeho tlačítku. */}
              <Button
                variant={showAssignPanel ? "secondary" : "primary"}
                disabled={saving}
                aria-busy={saving ? true : undefined}
                onClick={() => void createPlan()}
              >
                <Upload className="h-4 w-4" aria-hidden />
                {saving ? "Nahrávám…" : "Uložit půdorys"}
              </Button>
              <Button onClick={() => setShowCreatePlan(false)}>Zrušit</Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!plan ? (
        <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-4 py-10 text-center text-[var(--mj-ink-muted)]">
          {plans.length === 0
            ? "Zatím žádný půdorys. Nahrajte PDF 1NP / 2NP."
            : "Načítám plán…"}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Režim plánu"
                className="inline-flex gap-0.5 rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-0.5"
              >
                <button
                  type="button"
                  title="Výběr"
                  aria-label="Výběr"
                  aria-pressed={mode === "view"}
                  onClick={() => setMode("view")}
                  className={segmentClasses(mode === "view")}
                >
                  <MousePointer2 className="h-4 w-4" aria-hidden />
                </button>
                {canAdmin ? (
                  <button
                    type="button"
                    title="Kreslit místnost"
                    aria-label="Kreslit místnost"
                    aria-pressed={mode === "draw"}
                    onClick={() => {
                      setMode("draw");
                      setDraft([]);
                      setShowAssignPanel(false);
                      setSelectedRoomId(null);
                    }}
                    className={segmentClasses(mode === "draw")}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
                <button
                  type="button"
                  title="Posun (nebo mezerník)"
                  aria-label="Posun (nebo mezerník)"
                  aria-pressed={mode === "pan"}
                  onClick={() => setMode("pan")}
                  className={segmentClasses(mode === "pan")}
                >
                  <Hand className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <Button
                size="sm"
                className={ICON_BUTTON}
                title="Přiblížit"
                aria-label="Přiblížit"
                onClick={() => setScale((s) => Math.min(4, s * 1.2))}
              >
                <ZoomIn className="h-4 w-4" aria-hidden />
              </Button>
              <Button
                size="sm"
                className={ICON_BUTTON}
                title="Oddálit"
                aria-label="Oddálit"
                onClick={() => {
                  const min = minScale();
                  setScale((s) => Math.max(min, s / 1.2));
                }}
              >
                <ZoomOut className="h-4 w-4" aria-hidden />
              </Button>
              <Button size="sm" onClick={() => fitToWidth(imgNatural.w)}>
                <Crosshair className="h-3.5 w-3.5" aria-hidden />
                Reset
              </Button>
              {canAdmin ? (
                <label className={buttonClasses({ size: "sm" })}>
                  <Upload className="h-3.5 w-3.5" aria-hidden />
                  Vyměnit obrázek
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => void replaceImage(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : null}
              {canAdmin && draft.length >= 3 && !showAssignPanel ? (
                <Button size="sm" onClick={() => finishShape()}>
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  Dokončit tvar ({draft.length} bodů)
                </Button>
              ) : null}
              {draft.length > 0 ? (
                <Button size="sm" variant="ghost" onClick={cancelDraft}>
                  Zrušit kreslení
                </Button>
              ) : null}
              <span className="text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                {showAssignPanel
                  ? "Dokončete přiřazení v panelu vpravo: vytvořit novou nebo přiřadit existující."
                  : mode === "draw"
                    ? "Obkreslete místnost (≥3 body) → Dokončit → vytvořit nebo přiřadit existující. Enter / dvojklik na 1. bod také dokončí."
                    : "Klikněte na místnost. Majetek přetáhněte na jinou místnost. Neuložený polygon klikněte pro přiřazení."}
              </span>
            </div>

            <div
              ref={viewportRef}
              className="relative h-[min(70vh,720px)] overflow-hidden rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)]"
              onWheel={onWheel}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={() => {
                setHoverRoomId(null);
                setHoverPos(null);
              }}
              onClick={onClick}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => void onDropOnCanvas(e)}
              style={{ cursor: mode === "pan" || spaceDown.current ? "grab" : mode === "draw" ? "crosshair" : "default" }}
            >
              <div
                className="origin-top-left"
                style={{
                  transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                  width: imgNatural.w,
                  height: imgNatural.h,
                }}
              >
                {imageLoadError ? (
                  <div className="flex h-full min-h-[240px] items-center justify-center bg-[var(--mj-surface-raised)] p-6 text-center text-[14px] leading-5 text-[var(--mj-danger)]">
                    {imageLoadError}
                  </div>
                ) : null}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgRef}
                  key={planImageSrc}
                  src={planImageSrc}
                  alt={plan.name}
                  className={`pointer-events-none select-none ${imageLoadError ? "hidden" : ""}`}
                  style={{ width: imgNatural.w, height: imgNatural.h }}
                  onLoad={(e) => {
                    setImageLoadError("");
                    const img = e.currentTarget;
                    fitToWidth(plan.image_width || img.naturalWidth);
                    if (
                      planId &&
                      (!plan.image_width || !plan.image_height) &&
                      img.naturalWidth
                    ) {
                      void fetch(`/api/equipment/floor-plans/${planId}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          image_width: img.naturalWidth,
                          image_height: img.naturalHeight,
                        }),
                      }).then(() => loadPlan(planId));
                    }
                  }}
                  onError={() => {
                    setImageLoadError(
                      "Obrázek půdorysu se nepodařilo načíst (soubor na serveru chybí nebo není dostupný). Použijte „Vyměnit obrázek“ a nahrajte PDF/PNG/JPG znovu."
                    );
                  }}
                  draggable={false}
                />
                <svg
                  className="absolute left-0 top-0"
                  width={imgNatural.w}
                  height={imgNatural.h}
                  viewBox={`0 0 ${imgNatural.w} ${imgNatural.h}`}
                >
                  {plan.rooms.map((r) => {
                    if (!r.polygon) return null;
                    const color = r.plan_color || defaultPlanColor(r.id);
                    const active = r.id === selectedRoomId || r.id === hoverRoomId;
                    const dropTarget = draggingItemId != null && r.id === hoverRoomId;
                    const c = centroidOfPolygon(r.polygon);
                    return (
                      <g key={r.id}>
                        <polygon
                          points={polyToSvg(r.polygon)}
                          fill={color}
                          fillOpacity={dropTarget ? 0.55 : active ? 0.4 : 0.22}
                          stroke={color}
                          strokeWidth={active ? 3 / scale : 1.5 / scale}
                        />
                        <text
                          x={c.x * imgNatural.w}
                          y={c.y * imgNatural.h}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          className="pointer-events-none select-none"
                          fill={PLAN_LABEL_COLOR}
                          fontSize={12 / scale}
                          fontWeight={600}
                        >
                          {r.code}
                          {r._count?.equipment_items
                            ? ` (${r._count.equipment_items})`
                            : ""}
                        </text>
                      </g>
                    );
                  })}
                  {draft.length > 0 ? (
                    <g>
                      <polyline
                        points={polyToSvg(draft)}
                        fill="none"
                        stroke={PLAN_DRAFT_COLOR}
                        strokeWidth={2 / scale}
                        strokeDasharray={`${6 / scale} ${4 / scale}`}
                      />
                      {draft.length >= 3 ? (
                        <polygon
                          points={polyToSvg(draft)}
                          fill={PLAN_DRAFT_COLOR}
                          fillOpacity={0.15}
                          stroke={PLAN_DRAFT_COLOR}
                          strokeWidth={2 / scale}
                        />
                      ) : null}
                      {draft.map((p, i) => (
                        <circle
                          key={i}
                          cx={p.x * imgNatural.w}
                          cy={p.y * imgNatural.h}
                          r={4 / scale}
                          fill={PLAN_DRAFT_COLOR}
                        />
                      ))}
                    </g>
                  ) : null}
                </svg>
              </div>
              {hoverRoom && hoverPos && mode === "view" && draggingItemId == null ? (
                <div
                  className="pointer-events-none absolute z-20 w-64 max-w-[calc(100%-16px)] rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-2.5 text-[var(--mj-ink)] shadow-[var(--mj-shadow-pop)]"
                  style={{
                    left: Math.min(hoverPos.x + 14, Math.max(8, (viewportRef.current?.clientWidth ?? 320) - 272)),
                    top: Math.min(hoverPos.y + 14, Math.max(8, (viewportRef.current?.clientHeight ?? 240) - 180)),
                  }}
                >
                  <p className="m-0 text-[14px] leading-5 font-bold">
                    {hoverRoom.code} – {hoverRoom.name}
                  </p>
                  <p className="m-0 mb-1.5 text-[12px] leading-4 tabular-nums text-[var(--mj-ink-muted)]">
                    Majetek: {hoverRoom._count?.equipment_items ?? hoverItems.length}
                  </p>
                  {hoverItems.length === 0 ? (
                    <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">Žádný majetek v místnosti.</p>
                  ) : (
                    <ul className="m-0 flex max-h-44 list-none flex-col gap-1 overflow-y-auto p-0 text-[12px] leading-4">
                      {hoverItems.slice(0, 12).map((it) => (
                        <li key={it.id} className="border-t border-[color:var(--mj-line)] pt-1">
                          <span className="font-bold">{it.name}</span>
                          <span className="block text-[var(--mj-ink-muted)]">
                            {it.asset_tag ?? "—"}
                            {it.equipment_categories?.name ? ` · ${it.equipment_categories.name}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {hoverItems.length > 12 ? (
                    <p className="m-0 mt-1 text-[11px] leading-4 text-[var(--mj-ink-muted)]">
                      a dalších {hoverItems.length - 12}…
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <aside className="flex min-w-0 flex-col gap-3">
            {showAssignPanel && draft.length >= 3 && canAdmin ? (
              <Card
                title={
                  selectedRoomId && assignTab === "create" && mode === "draw"
                    ? "Nahradit tvar místnosti"
                    : "Přiřadit obkreslenou oblast"
                }
                className="p-4 border-[color:var(--mj-line-strong)]"
              >
                <div className="flex flex-col gap-3">
                  <p className="m-0 text-[12px] leading-4 tabular-nums text-[var(--mj-ink-muted)]">
                    Bodů polygonu: {draft.length}
                  </p>

                  {selectedRoomId && selectedRoom ? (
                    <Button
                      variant={assignVariants.replace}
                      className="w-full"
                      disabled={saving}
                      onClick={() => void replacePolygon()}
                    >
                      Uložit jako nový tvar „{selectedRoom.code}“
                    </Button>
                  ) : null}

                  <Segmented
                    ariaLabel="Způsob přiřazení"
                    className="w-full [&>button]:flex-1 [&>button]:justify-center"
                    onSelect={(value) => setAssignTab(value as "create" | "link")}
                    items={[
                      { value: "create", label: "Vytvořit novou", active: assignTab === "create" },
                      { value: "link", label: "Přiřadit existující", active: assignTab === "link" },
                    ]}
                  />

                  {assignTab === "create" ? (
                    <div className="flex flex-col gap-3">
                      <Field label="Název" htmlFor="plan-new-name">
                        <Input
                          className="text-[14px] leading-5"
                          placeholder="Název"
                          value={newRoomForm.name}
                          onChange={(e) => setNewRoomForm({ ...newRoomForm, name: e.target.value })}
                        />
                      </Field>
                      <Field label="Kód" htmlFor="plan-new-code">
                        <Input
                          className="font-mono text-[14px] leading-5 uppercase"
                          placeholder="Kód (např. V-ADM)"
                          value={newRoomForm.code}
                          onChange={(e) => setNewRoomForm({ ...newRoomForm, code: e.target.value })}
                        />
                      </Field>
                      <Field label="Barva na plánu" htmlFor="plan-new-color">
                        <input
                          id="plan-new-color"
                          type="color"
                          className={COLOR_INPUT}
                          value={newRoomForm.color || PLAN_COLOR_INPUT_FALLBACK}
                          onChange={(e) => setNewRoomForm({ ...newRoomForm, color: e.target.value })}
                        />
                      </Field>
                      <Button
                        variant={assignVariants.create}
                        className="w-full"
                        disabled={saving}
                        onClick={() => void saveNewRoom()}
                      >
                        Vytvořit místnost
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <Select
                        aria-label="Existující místnost"
                        value={linkRoomId}
                        onChange={(nextId) => {
                          setLinkRoomId(nextId);
                          const room = linkableRooms.find((r) => String(r.id) === nextId);
                          if (room) applyRoomToForm(room);
                        }}
                        allLabel="— Vyberte místnost —"
                        options={linkableRooms.map((r) => ({ value: String(r.id), label: `${r.code} – ${r.name}` }))}
                      />
                      {linkRoomPreview ? (
                        <Alert tone="success" title={`${linkRoomPreview.code} – ${linkRoomPreview.name}`}>
                          <p className="m-0 mt-1 text-[12px] leading-4">
                            Název a kód zůstanou beze změny. Uloží se jen polygon na plánu.
                          </p>
                        </Alert>
                      ) : null}
                      {linkableRooms.length === 0 ? (
                        <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                          Žádná místnost bez polygonu. Nejdřív ji vytvořte v seznamu místností, nebo použijte
                          „Vytvořit novou“.
                        </p>
                      ) : null}
                      <Field label="Barva na plánu" htmlFor="plan-link-color">
                        <input
                          id="plan-link-color"
                          type="color"
                          className={COLOR_INPUT}
                          value={newRoomForm.color || PLAN_COLOR_INPUT_FALLBACK}
                          onChange={(e) => setNewRoomForm({ ...newRoomForm, color: e.target.value })}
                        />
                      </Field>
                      <Button
                        variant={assignVariants.link}
                        className="w-full"
                        disabled={saving || !linkRoomId}
                        onClick={() => void linkExistingRoom()}
                      >
                        Přiřadit k polygonu
                      </Button>
                    </div>
                  )}

                  <Button variant="ghost" className="w-full" onClick={cancelDraft}>
                    Zrušit
                  </Button>
                </div>
              </Card>
            ) : null}

            {selectedRoom && !(showAssignPanel && draft.length >= 3) ? (
              <section className={cn(PANEL_BOX, "flex flex-col gap-3")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums [overflow-wrap:anywhere]">
                      {selectedRoom.name}
                    </h2>
                    <p className="m-0 font-mono text-[14px] leading-5 text-[var(--mj-ink-muted)]">{selectedRoom.code}</p>
                  </div>
                  <Link href={`/equipment/rooms/${selectedRoom.id}`} className={cn(TEXT_LINK, "text-[13px] leading-[18px]")}>
                    Detail
                  </Link>
                </div>

                {canAdmin ? (
                  <div className="flex flex-col gap-2 border-t border-[color:var(--mj-line)] pt-3">
                    <Field label="Název" htmlFor="plan-room-name">
                      <Input
                        className="text-[14px] leading-5"
                        value={newRoomForm.name}
                        onChange={(e) => setNewRoomForm({ ...newRoomForm, name: e.target.value })}
                      />
                    </Field>
                    <Field label="Kód" htmlFor="plan-room-code">
                      <Input
                        className="font-mono text-[14px] leading-5"
                        value={newRoomForm.code}
                        onChange={(e) => setNewRoomForm({ ...newRoomForm, code: e.target.value })}
                      />
                    </Field>
                    <Field label="Barva na plánu" htmlFor="plan-room-color">
                      <input
                        id="plan-room-color"
                        type="color"
                        className={COLOR_INPUT}
                        value={newRoomForm.color || defaultPlanColor(selectedRoom.id)}
                        onChange={(e) => setNewRoomForm({ ...newRoomForm, color: e.target.value })}
                      />
                    </Field>
                    <Button className="w-full" disabled={saving} onClick={() => void updateSelectedRoom()}>
                      Uložit údaje
                    </Button>
                    <Button
                      className="w-full"
                      onClick={() => {
                        setMode("draw");
                        setDraft(selectedRoom.polygon ?? []);
                        setShowAssignPanel(false);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      Překreslit tvar
                    </Button>
                    <Button variant="danger" className="w-full" onClick={() => void clearPolygon()}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      Odebrat z plánu
                    </Button>
                  </div>
                ) : null}

                <div className="border-t border-[color:var(--mj-line)] pt-3">
                  <h3 className="m-0 mb-2 text-[14px] leading-5 font-bold tabular-nums">
                    Majetek ({roomItems.length})
                  </h3>
                  {roomItems.length === 0 ? (
                    <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">Prázdná místnost.</p>
                  ) : (
                    <ul className="m-0 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0 text-[14px] leading-5">
                      {roomItems.map((it) => (
                        <li
                          key={it.id}
                          draggable={canWrite}
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/equipment-id", String(it.id));
                            setDraggingItemId(it.id);
                          }}
                          onDragEnd={() => setDraggingItemId(null)}
                          className={cn(
                            "rounded-[var(--mj-radius-md)] border border-[color:var(--mj-line)] px-2 py-1.5",
                            canWrite && "cursor-grab hover:bg-[var(--mj-surface-sunken)] active:cursor-grabbing",
                          )}
                        >
                          <Link href={`/equipment/${it.id}`} className={cn(TEXT_LINK, "font-bold")}>
                            {it.name}
                          </Link>
                          <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                            {it.asset_tag ?? "—"} · {it.status ?? "—"}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {canWrite ? (
                    <p className="m-0 mt-2 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                      Přetáhněte položku na jinou místnost na plánu.
                    </p>
                  ) : null}
                </div>
              </section>
            ) : (
              <section className={cn(PANEL_BOX, "text-[14px] leading-5 text-[var(--mj-ink-muted)]")}>
                <p className="m-0 font-bold text-[var(--mj-ink)]">{plan.name}</p>
                <p className="m-0 mt-1">
                  {plan.floor_label}
                  {plan.building ? ` · ${plan.building}` : ""}
                </p>
                <p className="m-0 mt-3 text-[12px] leading-4">
                  Klikněte na vybarvenou místnost pro detail a majetek.
                  {canAdmin ? " Tužkou nakreslíte novou místnost." : ""}
                </p>
                <ul className="m-0 mt-3 flex max-h-80 list-none flex-col gap-1 overflow-y-auto p-0 text-[12px] leading-4">
                  {plan.rooms
                    .filter((r) => r.polygon)
                    .map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          className={cn(TEXT_LINK, "cursor-pointer border-0 bg-transparent p-0 text-left")}
                          onClick={() => setSelectedRoomId(r.id)}
                        >
                          {r.code} – {r.name}
                          {r._count?.equipment_items != null
                            ? ` (${r._count.equipment_items})`
                            : ""}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
