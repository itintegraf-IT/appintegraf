"use client";

import { useEffect, useMemo, useState } from "react";
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  DEFAULT_EQUIPMENT_LABEL_TEMPLATE,
  PAPER_SAFE_MARGIN_MM,
  getTemplateSpec,
  labelGridFitError,
  labelsPerPage,
  type EquipmentLabelGridSpec,
  type EquipmentLabelTemplateKey,
} from "@/lib/equipment/label-layout";
import { DEFAULT_LABEL_OWNER_TEXT, LABEL_OWNER_TEXT_MAX } from "@/lib/equipment/label-text";
import { cn } from "@/lib/utils";
import { CHOICE } from "../../_components/FormLayout";
import { Alert } from "../../_components/ui/Alert";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { Field, Input } from "../../_components/ui/Field";
import { Select } from "../../_components/ui/Select";
import { INLINE_ERROR, MUTED_TEXT, SettingsPageHeader } from "../_components/SettingsShell";

/*
 * Vzhled (Task 15, artboard Nastaveni): nastavení v kartě (pole sady s popisky jako dřív), náhled A4 v druhé kartě.
 * Arch v náhledu je papír `--mj-paper` (bílý i v tmavém režimu), štítky obrysem, bezpečný okraj čárkovaně.
 * Jediná červená akce je Uložit. Chyba rozměrů zůstává jako `role="alert"` u polí.
 */

type TemplateOpt = {
  key: EquipmentLabelTemplateKey;
  label: string;
  labelsPerPage: number;
  spec: EquipmentLabelGridSpec;
};

type ApiResponse = {
  settings: {
    templateKey: EquipmentLabelTemplateKey;
    useCustom: boolean;
    customSpec: EquipmentLabelGridSpec;
    ownerText: string;
  };
  templates: TemplateOpt[];
  labelsPerPage?: number;
  error?: string;
};

const emptySpec: EquipmentLabelGridSpec = getTemplateSpec(DEFAULT_EQUIPMENT_LABEL_TEMPLATE);

/*
 * Náhled archu A4: papír `--mj-paper` je bílý v obou režimech, kreslí se proto jen tokenem, který je také v obou
 * režimech stejný: `--mj-line-strong` (#837F80, na bílé asi 3,9 : 1). Štítek = plná linka + světlá výplň
 * (stejná barva na 12 %), bezpečný okraj = čárkovaná linka bez výplně, takže se od sebe liší tvarem i plochou.
 */
export const PREVIEW_LABEL =
  "absolute border border-solid border-[color:var(--mj-line-strong)] bg-[color-mix(in_srgb,var(--mj-line-strong)_12%,transparent)]";
export const PREVIEW_SAFE_MARGIN =
  "pointer-events-none absolute border border-dashed border-[color:var(--mj-line-strong)]";

function GridPreview({ spec }: { spec: EquipmentLabelGridSpec }) {
  const scale = 1.1;
  const pageW = A4_WIDTH_MM * scale;
  const pageH = A4_HEIGHT_MM * scale;
  const cells = useMemo(() => {
    const out: { left: number; top: number; w: number; h: number }[] = [];
    for (let row = 0; row < spec.rows; row++) {
      for (let col = 0; col < spec.cols; col++) {
        out.push({
          left: (spec.marginLeftMm + col * (spec.labelWidthMm + spec.colGapMm)) * scale,
          top: (spec.marginTopMm + row * (spec.labelHeightMm + spec.rowGapMm)) * scale,
          w: spec.labelWidthMm * scale,
          h: spec.labelHeightMm * scale,
        });
      }
    }
    return out;
  }, [spec, scale]);

  return (
    <div
      className="relative mx-auto border border-[color:var(--mj-line-strong)] bg-[var(--mj-paper)] [color-scheme:light]"
      style={{ width: pageW, height: pageH }}
      aria-hidden
    >
      {cells.map((c, i) => (
        <div
          key={i}
          className={PREVIEW_LABEL}
          style={{ left: c.left, top: c.top, width: c.w, height: c.h }}
        />
      ))}
      <div
        className={PREVIEW_SAFE_MARGIN}
        style={{
          left: PAPER_SAFE_MARGIN_MM * scale,
          top: PAPER_SAFE_MARGIN_MM * scale,
          width: (A4_WIDTH_MM - 2 * PAPER_SAFE_MARGIN_MM) * scale,
          height: (A4_HEIGHT_MM - 2 * PAPER_SAFE_MARGIN_MM) * scale,
        }}
      />
    </div>
  );
}

export default function LabelsSettingsClient() {
  const [templates, setTemplates] = useState<TemplateOpt[]>([]);
  const [templateKey, setTemplateKey] = useState<EquipmentLabelTemplateKey>(DEFAULT_EQUIPMENT_LABEL_TEMPLATE);
  const [useCustom, setUseCustom] = useState(false);
  const [spec, setSpec] = useState<EquipmentLabelGridSpec>(emptySpec);
  const [ownerText, setOwnerText] = useState(DEFAULT_LABEL_OWNER_TEXT);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/equipment/settings/label-grid");
      const data = (await res.json().catch(() => ({}))) as ApiResponse;
      if (!res.ok) {
        setError(data.error ?? "Chyba načtení");
        return;
      }
      setTemplates(data.templates ?? []);
      setTemplateKey(data.settings.templateKey);
      setUseCustom(data.settings.useCustom);
      setSpec(data.settings.customSpec);
      setOwnerText(data.settings.ownerText ?? DEFAULT_LABEL_OWNER_TEXT);
    } catch {
      setError("Chyba načtení");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const previewSpec = useMemo(() => {
    if (useCustom) return spec;
    return templates.find((t) => t.key === templateKey)?.spec ?? spec;
  }, [useCustom, spec, templates, templateKey]);
  const fitError = labelGridFitError(previewSpec);

  const applyTemplateToCustom = (key: EquipmentLabelTemplateKey) => {
    const t = templates.find((x) => x.key === key);
    if (t) setSpec({ ...t.spec });
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setOkMsg("");
    try {
      const res = await fetch("/api/equipment/settings/label-grid", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateKey,
          useCustom,
          customSpec: spec,
          ownerText,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as ApiResponse;
      if (!res.ok) {
        setError(data.error ?? "Chyba uložení");
        return;
      }
      setOkMsg(
        `Uloženo. Na stránku se vejde ${labelsPerPage(previewSpec)} štítků (výchozí pro hromadný tisk).`
      );
      if (data.settings) {
        setTemplateKey(data.settings.templateKey);
        setUseCustom(data.settings.useCustom);
        setSpec(data.settings.customSpec);
        setOwnerText(data.settings.ownerText);
      }
    } catch {
      setError("Chyba uložení");
    } finally {
      setSaving(false);
    }
  };

  const setNum = (key: keyof EquipmentLabelGridSpec, value: string) => {
    const n = parseFloat(value);
    setSpec((prev) => ({ ...prev, [key]: Number.isFinite(n) ? n : prev[key] }));
  };

  return (
    <>
      <SettingsPageHeader
        crumb="Štítky / mřížka A4"
        title="Štítky / mřížka A4"
        subtitle="Rozložení QR štítků na arch A4 — jeden formát pro majetek i místnosti"
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {okMsg ? <Alert tone="success">{okMsg}</Alert> : null}
      {loading ? <p className={MUTED_TEXT}>Načítání…</p> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex flex-col gap-4">
            <Field htmlFor="labels-template" label="Výchozí šablona">
              <Select
                id="labels-template"
                value={templateKey}
                onChange={(value) => {
                  const key = value as EquipmentLabelTemplateKey;
                  setTemplateKey(key);
                  if (!useCustom) applyTemplateToCustom(key);
                }}
                options={templates.map((t) => ({ value: t.key, label: `${t.label} · ${t.labelsPerPage}/stránku` }))}
              />
            </Field>

            <Field htmlFor="labels-owner-text" label="Text vlastníka na štítku" hint="Prázdné pole = štítek bez řádku vlastníka.">
              <Input
                type="text"
                maxLength={LABEL_OWNER_TEXT_MAX}
                value={ownerText}
                onChange={(e) => setOwnerText(e.target.value)}
              />
            </Field>

            <label className="flex min-h-9 items-center gap-2 text-[14px] leading-5 text-[var(--mj-ink)]">
              <input
                type="checkbox"
                className={CHOICE}
                checked={useCustom}
                onChange={(e) => {
                  setUseCustom(e.target.checked);
                  if (e.target.checked) applyTemplateToCustom(templateKey);
                }}
              />
              Použít vlastní rozměry (mm) místo vestavěné šablony
            </label>

            <div className={cn("grid gap-3 sm:grid-cols-2", !useCustom && "opacity-50")}>
              {(
                [
                  ["cols", "Sloupce"],
                  ["rows", "Řádky"],
                  ["labelWidthMm", "Šířka štítku (mm)"],
                  ["labelHeightMm", "Výška štítku (mm)"],
                  ["marginTopMm", "Horní okraj (mm)"],
                  ["marginLeftMm", "Levý okraj (mm)"],
                  ["colGapMm", "Mezera sloupců (mm)"],
                  ["rowGapMm", "Mezera řádků (mm)"],
                ] as const
              ).map(([key, label]) => (
                <Field key={key} htmlFor={`labels-${key}`} label={label}>
                  <Input
                    type="number"
                    step={key === "cols" || key === "rows" ? 1 : 0.5}
                    disabled={!useCustom}
                    className="tabular-nums"
                    value={spec[key]}
                    onChange={(e) => setNum(key, e.target.value)}
                  />
                </Field>
              ))}
            </div>

            {fitError ? (
              <p role="alert" className={INLINE_ERROR}>
                {fitError}
              </p>
            ) : null}
            <p className={MUTED_TEXT}>
              Obsah štítku drží odstup {PAPER_SAFE_MARGIN_MM} mm od okraje papíru (čárkovaně v náhledu), aby ho tiskárna
              neořízla.
            </p>
            <p className={cn(MUTED_TEXT, "tabular-nums")}>
              Na stránku: <strong className="text-[var(--mj-ink)]">{labelsPerPage(previewSpec)}</strong> štítků (
              {previewSpec.cols}×{previewSpec.rows}, {previewSpec.labelWidthMm}×
              {previewSpec.labelHeightMm} mm)
            </p>

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={saving || Boolean(fitError)} onClick={() => void save()}>
                {saving ? "Ukládám…" : "Uložit"}
              </Button>
              <Button
                onClick={() => {
                  setUseCustom(false);
                  applyTemplateToCustom(templateKey);
                }}
              >
                Obnovit ze šablony
              </Button>
              <ButtonLink href="/equipment/rooms">Zpět na místnosti</ButtonLink>
            </div>
          </div>
        </Card>

        <Card title="Náhled A4" className="bg-[var(--mj-surface-sunken)]">
          <div className="overflow-auto">
            <GridPreview spec={previewSpec} />
          </div>
        </Card>
      </div>
    </>
  );
}
