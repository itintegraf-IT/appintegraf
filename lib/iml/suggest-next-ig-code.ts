/** Typ etikety ve středním segmentu IG kódu (prefix-typ-pořadí). */
export const IG_LABEL_TYPE_OPTIONS = [
  { value: "01", label: "01 — vanička" },
  { value: "02", label: "02 — víčko" },
  { value: "03", label: "03 — obvodová etiketa" },
] as const;

export type IgLabelTypeCode = (typeof IG_LABEL_TYPE_OPTIONS)[number]["value"];

export const IG_CODE_MODES = ["integraf", "customer"] as const;
export type IgCodeMode = (typeof IG_CODE_MODES)[number];

export const IG_CODE_PATTERN = /^(\d{2,3})-(\d{2})-(\d{3})$/;

export function normalizeIgCodeMode(raw: unknown): IgCodeMode {
  return raw === "customer" ? "customer" : "integraf";
}

export function normalizeIgCodePrefix(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (!/^\d{2,3}$/.test(s)) return null;
  return s;
}

export function isIgLabelTypeCode(raw: string): raw is IgLabelTypeCode {
  return IG_LABEL_TYPE_OPTIONS.some((o) => o.value === raw);
}

/**
 * Typ tvaru z `iml_shape_catalog.shape_type` → střední segment IG kódu.
 * CUP/LID/WRAP; OTHER a neznámé → null.
 */
export function mapShapeTypeToIgLabelType(
  shapeType: string | null | undefined
): IgLabelTypeCode | null {
  const t = (shapeType ?? "").trim().toUpperCase();
  if (t === "CUP") return "01";
  if (t === "LID") return "02";
  if (t === "WRAP") return "03";
  return null;
}

export function parseIgCodeSegments(
  code: string | null | undefined
): { prefix: string; labelType: string; seq: number } | null {
  const m = (code ?? "").trim().match(IG_CODE_PATTERN);
  if (!m) return null;
  return {
    prefix: m[1],
    labelType: m[2],
    seq: parseInt(m[3], 10),
  };
}

export function formatIgCode(prefix: string, labelType: string, seq: number): string {
  return `${prefix}-${labelType}-${String(seq).padStart(3, "0")}`;
}

export type SuggestNextIgCodeInput = {
  mode: IgCodeMode;
  prefix: string | null;
  labelType: string;
  /** Existující ig_code v katalogu (pro max seq + unikátnost). */
  existingIgCodes: string[];
};

export type SuggestNextIgCodeResult =
  | {
      enabled: true;
      prefix: string;
      labelType: string;
      lastCode: string | null;
      suggestedCode: string;
    }
  | {
      enabled: false;
      reason: string;
      prefix?: string | null;
      labelType?: string;
      lastCode?: string | null;
      suggestedCode?: null;
    };

/**
 * Navrhne další IG kód pro prefix + typ etikety.
 * Pořadí = max existující pro daný prefix-typ + 1; při kolizi ++ dokud volné.
 */
export function suggestNextIgCode(
  input: SuggestNextIgCodeInput
): SuggestNextIgCodeResult {
  if (input.mode !== "integraf") {
    return {
      enabled: false,
      reason: "Zákazník používá vlastní kódy — našeptávač IG řady je vypnutý.",
    };
  }
  const prefix = normalizeIgCodePrefix(input.prefix);
  if (!prefix) {
    return {
      enabled: false,
      reason: "U zákazníka chybí prefix IG řady.",
      prefix: input.prefix,
    };
  }
  if (!isIgLabelTypeCode(input.labelType)) {
    return {
      enabled: false,
      reason: "Zvolte typ etikety (01 vanička / 02 víčko / 03 obvodová).",
      prefix,
      labelType: input.labelType,
    };
  }

  const matching = input.existingIgCodes
    .map((c) => parseIgCodeSegments(c))
    .filter(
      (p): p is NonNullable<typeof p> =>
        p != null && p.prefix === prefix && p.labelType === input.labelType
    );

  let maxSeq = 0;
  let lastCode: string | null = null;
  for (const p of matching) {
    if (p.seq >= maxSeq) {
      maxSeq = p.seq;
      lastCode = formatIgCode(p.prefix, p.labelType, p.seq);
    }
  }

  const used = new Set(
    input.existingIgCodes.map((c) => c.trim().toLowerCase()).filter(Boolean)
  );

  let nextSeq = maxSeq + 1;
  if (nextSeq > 999) {
    return {
      enabled: false,
      reason: `Pořadí pro ${prefix}-${input.labelType} překročilo 999.`,
      prefix,
      labelType: input.labelType,
      lastCode,
    };
  }

  let suggested = formatIgCode(prefix, input.labelType, nextSeq);
  while (used.has(suggested.toLowerCase()) && nextSeq < 999) {
    nextSeq += 1;
    suggested = formatIgCode(prefix, input.labelType, nextSeq);
  }
  if (used.has(suggested.toLowerCase())) {
    return {
      enabled: false,
      reason: `Nelze najít volný kód v řadě ${prefix}-${input.labelType}.`,
      prefix,
      labelType: input.labelType,
      lastCode,
    };
  }

  return {
    enabled: true,
    prefix,
    labelType: input.labelType,
    lastCode,
    suggestedCode: suggested,
  };
}
