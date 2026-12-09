import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { canAdministerEquipment } from "@/lib/equipment/access";
import { inventoryInProgress } from "@/lib/equipment/inventory-guard";
import { applyBaselineImport, type BaselineSkipped } from "@/lib/equipment/baseline-import/apply";
import { loadBaselineContext } from "@/lib/equipment/baseline-import/load";
import { BASELINE_MAX_ROWS, parseBaselineSheet } from "@/lib/equipment/baseline-import/parse";
import { planBaselineImport } from "@/lib/equipment/baseline-import/plan";
import type { BaselineRow, BaselineTotals } from "@/lib/equipment/baseline-import/types";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_HINT = "Nahrajte balíček převzetí stavu (Excel .xlsx)";
const INVENTORY_BLOCK = "Probíhá inventura nebo inventarizace — převzetí stavu počká na její dokončení.";
const NOT_IN_FILE = "Řádek v souboru není nebo má chybu";

function bad(error: string, field: string) {
  return NextResponse.json({ error, field }, { status: 400 });
}

/** Výběr řádků: JSON pole čísel řádků v Excelu — celá kladná, unikátní, nejvýš `BASELINE_MAX_ROWS`. */
function parseRowSelection(raw: FormDataEntryValue | null): Set<number> | null {
  if (typeof raw !== "string") return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > BASELINE_MAX_ROWS) return null;
  const out = new Set<number>();
  for (const n of value) {
    if (typeof n !== "number" || !Number.isInteger(n) || n <= 0 || out.has(n)) return null;
    out.add(n);
  }
  return out;
}

/**
 * Kontrolní součty nad skutečným stavem DB po zápisu — bez simulace, takže nevybrané řádky
 * a řádky z nezapsaných dávek se nepočítají. Zápis už proběhl — chyba tady ho nesmí zamlčet.
 */
async function totalsAfterApply(rows: BaselineRow[]): Promise<BaselineTotals | null> {
  try {
    return planBaselineImport(rows, await loadBaselineContext(prisma), { simulate: false }).totals;
  } catch (e) {
    console.error("[equipment/baseline-import/apply] přepočet součtů po zápisu", e);
    return null;
  }
}

/**
 * Převzetí stavu majetku z balíčku (list `Převzetí`). `mode=preview` vrátí plán proti živé DB,
 * `mode=apply` provede vybrané řádky po dávkách. Soubor se posílá i při provedení — plán se
 * počítá znovu na serveru (v každé dávce nad stavem v transakci), výběru od klienta se věří
 * jen jako seznamu čísel řádků. Provedení během inventury / inventarizace 409; náhled projde
 * a blokaci hlásí v `inventoryInProgress`.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canAdministerEquipment(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return bad(FILE_HINT, "file");
  }
  const mode = formData.get("mode");
  if (mode !== "preview" && mode !== "apply") return bad("Neznámý režim převzetí stavu", "mode");

  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return bad(FILE_HINT, "file");
  const fileName = file.name.slice(0, 200);
  if (!fileName.toLowerCase().endsWith(".xlsx")) return bad("Povolený formát: .xlsx", "file");
  if (file.size > MAX_FILE_BYTES) return bad("Soubor je větší než 10 MB.", "file");

  let selected = new Set<number>();
  if (mode === "apply") {
    const parsed = parseRowSelection(formData.get("rows"));
    if (!parsed) return bad("Neplatný výběr řádků", "rows");
    selected = parsed;
  }

  let rows: BaselineRow[];
  try {
    const inProgress = await inventoryInProgress();
    if (mode === "apply" && inProgress) {
      return NextResponse.json({ error: INVENTORY_BLOCK }, { status: 409 });
    }

    const sheet = parseBaselineSheet(Buffer.from(await file.arrayBuffer()));
    const fileError = sheet.errors.find((e) => e.rowNumber === 0);
    if (fileError) return bad(fileError.error, "file");
    rows = sheet.rows;

    if (mode === "preview") {
      const plan = planBaselineImport(rows, await loadBaselineContext(prisma));
      return NextResponse.json({
        fileName,
        counts: plan.counts,
        totals: plan.totals,
        // „Beze změny“ jen v počtech — drží velikost odpovědi rozumnou i při opakovaném nahrání.
        rows: plan.rows.filter((r) => r.state !== "unchanged"),
        errors: sheet.errors,
        inventoryInProgress: inProgress,
      });
    }
  } catch (e) {
    console.error(`[equipment/baseline-import/${mode}]`, e);
    return NextResponse.json(
      { error: mode === "apply" ? "Převzetí stavu se nepodařilo spustit. Nic se nezměnilo." : "Soubor se nepodařilo zpracovat." },
      { status: 500 }
    );
  }

  try {
    const inFile = new Set(rows.map((r) => r.rowNumber));
    const missing: BaselineSkipped[] = [...selected]
      .filter((n) => !inFile.has(n))
      .map((rowNumber) => ({ rowNumber, reason: NOT_IN_FILE }));
    const result = await applyBaselineImport(rows, selected, userId, fileName);
    const totals = await totalsAfterApply(rows);
    return NextResponse.json({
      applied: result.applied,
      skipped: [...result.skipped, ...missing].sort((a, b) => a.rowNumber - b.rowNumber),
      partial: result.partial,
      failedBatch: result.failedBatch,
      totals,
    });
  } catch (e) {
    // Dávky se zapisují samostatně — po chybě nemusí platit „nic se nezměnilo“.
    console.error("[equipment/baseline-import/apply]", e);
    return NextResponse.json(
      { error: "Převzetí stavu se nepodařilo dokončit. Nahrajte soubor znovu a zkontrolujte náhled." },
      { status: 500 }
    );
  }
}
