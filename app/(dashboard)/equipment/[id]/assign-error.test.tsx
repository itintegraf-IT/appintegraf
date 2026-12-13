import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * Chybové hlášení karty Držitel (`EquipmentAssignClient`) je hlášení sady `<Alert tone="danger">`
 * s `role="alert"`, aby ho čtečka ohlásila (R40, vlna 1).
 *
 * Chyba vzniká až po odpovědi API (klientský stav). renderToStaticMarkup efekty ani události nespouští,
 * a proto test podvrhne `useState`: počáteční prázdný řetězec nahradí textem chyby. Prázdný řetězec
 * je výchozí hodnota stavu `error` (a polí formuláře přiřazení, který je zavřený a nevykreslí se).
 * Podvržení platí pro celý soubor, proto je test ve vlastním souboru.
 */

const CHYBA = "Chyba při přiřazování";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: ((initial: unknown) => actual.useState(initial === "" ? CHYBA : initial)) as typeof actual.useState,
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

import { EquipmentAssignClient } from "./EquipmentAssignClient";

const html = (el: ReactElement) => renderToStaticMarkup(el);

describe("EquipmentAssignClient — chybové hlášení", () => {
  it("chyba je Alert sady s role=alert a původním textem", () => {
    const m = html(
      <EquipmentAssignClient
        equipmentId={1}
        assignmentId={null}
        status="skladem"
        canAssign
        canReturn={false}
        assignedTo={null}
        assignedAt={null}
      />,
    );
    const alert = m.match(/<div[^>]*role="alert"[^>]*>[\s\S]*?<\/div><\/div>/)?.[0] ?? "";
    expect(alert).not.toBe("");
    expect(alert).toContain(CHYBA);
    expect(alert).toContain("bg-[var(--mj-danger-soft)]");
    expect(alert).toContain("Chyba</strong>");
    expect(m.split('role="alert"').length - 1).toBe(1);
    // Dřívější ručně stavěný box (okraj v --mj-danger) už není.
    expect(m).not.toContain("border-[color:var(--mj-danger)]");
  });
});
