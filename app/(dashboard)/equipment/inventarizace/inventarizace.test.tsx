import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/equipment/inventarizace",
  useSearchParams: () => new URLSearchParams(),
}));

import { findForbiddenClasses } from "../_theme/igis-classes";
import { CampaignClient } from "./[id]/CampaignClient";
import { ApproveDialog, ReturnDialog } from "./[id]/CampaignDialogs";
import { CampaignGroupRow, type CampaignGroup } from "./[id]/CampaignGroupRow";
import { CampaignListClient, type CampaignListItem } from "./CampaignListClient";

/**
 * Inventarizace (Task 14, vzor Inventarizace): seznam se založením a detail s průběhem po skupinách,
 * spuštěním, schválením / vrácením a uzavřením. Markup přes renderToStaticMarkup (bez DOM).
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);
const classesOf = (tag: string | undefined) =>
  (tag ?? "").match(/\sclass="([^"]*)"/)?.[1].replace(/&amp;/g, "&").split(/\s+/) ?? [];
const tags = (markup: string, name: string): string[] => markup.match(new RegExp(`<${name}(\\s[^>]*)?>`, "g")) ?? [];
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
function buttonWithText(markup: string, text: string): string | undefined {
  const re = /<button(\s[^>]*)?>([\s\S]*?)<\/button>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (textOf(m[2]).trim() === text) return `<button${m[1] ?? ""}>`;
  }
  return undefined;
}
function badgeWithText(markup: string, text: string): string | undefined {
  const re = /<span(\s[^>]*)>(?:<svg[\s\S]*?<\/svg>|<span[^>]*><\/span>)<span[^>]*>([^<]*)<\/span><\/span>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (m[2] === text) return `<span${m[1]}>`;
  }
  return undefined;
}
/** Markup bez (zavřených) dialogů — počítání hlavních akcí obrazovky. */
const withoutDialogs = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
const PRIMARY_BG = "bg-[var(--mj-action,var(--mj-primary))]";
const primaryButtons = (markup: string) => tags(withoutDialogs(markup), "button").filter((b) => classesOf(b).includes(PRIMARY_BG));

const CAMPAIGNS: CampaignListItem[] = [
  {
    id: 3,
    name: "Inventarizace 2026",
    asOfDate: "2026-12-31",
    status: "active",
    managerName: "Jana Ukázková",
    startedAt: "2026-12-01T09:00:00.000Z",
    closedAt: null,
    groups: 3,
    approved: 1,
  },
  {
    id: 2,
    name: "Inventarizace 2025",
    asOfDate: "2025-12-31",
    status: "closed",
    managerName: "Jana Ukázková",
    startedAt: "2025-12-01T09:00:00.000Z",
    closedAt: "2026-01-20T09:00:00.000Z",
    groups: 2,
    approved: 2,
  },
];

const list = (campaigns = CAMPAIGNS) =>
  html(
    <CampaignListClient
      campaigns={campaigns}
      users={[
        { id: 1, label: "Ukázková Jana" },
        { id: 2, label: "Vzorový Petr" },
      ]}
      currentUserId={1}
      defaultName="Inventarizace 2026"
      defaultAsOfDate="2026-12-31"
    />,
  );

describe("CampaignListClient — přehled a založení inventarizace", () => {
  const out = list();

  it("nadpis a popis jako dřív", () => {
    expect(out).toMatch(/<h1[^>]*>Inventarizace<\/h1>/);
    expect(textOf(out)).toContain("Tady ji sledujete, schvalujete a uzavíráte.");
    expect(out).toMatch(/<h2[^>]*id="campaigns-heading"[^>]*>Přehled<\/h2>/);
  });

  it("řádek inventarizace: odkaz na detail, stav jako štítek, datum, odpovědná osoba, schválené skupiny, zahájení / uzavření", () => {
    expect(out).toContain('href="/equipment/inventarizace/3"');
    expect(out).toContain('href="/equipment/inventarizace/2"');
    const text = textOf(out);
    expect(text).toContain("k datu 31. 12. 2026");
    expect(text).toContain("Odpovídá: Jana Ukázková");
    expect(text).toContain("Schváleno 1 / 3 skupin");
    expect(text).toMatch(/Zahájeno 1\. 12\. 2026/);
    expect(text).toMatch(/Uzavřeno 20\. 1\. 2026/);
    expect(classesOf(badgeWithText(out, "Probíhá"))).toContain("bg-[var(--mj-warning-soft)]");
    expect(classesOf(badgeWithText(out, "Uzavřená"))).toContain("bg-[var(--mj-success-soft)]");
  });

  it("prázdný seznam: výzva k založení", () => {
    expect(textOf(list([]))).toContain("Zatím žádná inventarizace. Založte první níže.");
  });

  it("formulář: pole sady se stejnými id, nápověda osoby a jediná hlavní akce Založit inventarizaci", () => {
    expect(out).toMatch(/<h2[^>]*id="campaign-create-heading"[^>]*>Nová inventarizace<\/h2>/);
    const name = tags(out, "input").find((t) => t.includes('id="campaign-name"'));
    expect(name).toContain('value="Inventarizace 2026"');
    expect(name).toMatch(/maxlength="200"/i);
    expect(out).toContain('id="campaign-date"');
    expect(out).toContain('id="campaign-manager"');
    expect(out).toContain('id="campaign-manager-hint"');
    expect(textOf(out)).toContain("Dostává upozornění na odevzdané inventury a podepisuje soupis.");
    expect(tags(out, "textarea").some((t) => t.includes('id="campaign-notes"') && /maxlength="5000"/i.test(t))).toBe(true);
    expect(textOf(out)).toContain("Poznámka (nepovinná)");
    const submit = buttonWithText(out, "Založit inventarizaci");
    expect(submit).toContain('type="submit"');
    expect(primaryButtons(out)).toHaveLength(1);
    expect(textOf(out)).toContain("Založení nic nespouští — inventury skupin vzniknou až tlačítkem Spustit na detailu.");
  });

  it("v markupu není žádná zakázaná třída", () => {
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});

const GROUP: CampaignGroup = {
  id: 41,
  categoryName: "Nábytek",
  responsibleName: "Petr Vzorový",
  method: "scan",
  status: "submitted",
  submittedAt: "2026-12-08T10:00:00.000Z",
  submittedByName: "Petr Vzorový",
  approvedAt: null,
  approvedByName: null,
  returnedNote: "Doplňte vysvětlení",
  found: 12,
  expected: 14,
  differences: 2,
};

type Campaign = Parameters<typeof CampaignClient>[0]["campaign"];

const CAMPAIGN: Campaign = {
  id: 3,
  name: "Inventarizace 2026",
  asOfDate: "2026-12-31",
  status: "active",
  managerName: "Jana Ukázková",
  startedAt: "2026-12-01T09:00:00.000Z",
  closedAt: null,
  notes: "Pozor na sklad.",
};

const detail = (over: Partial<Campaign> = {}, groups: CampaignGroup[] = [GROUP], otherActive: { id: number; name: string } | null = null) =>
  html(<CampaignClient campaign={{ ...CAMPAIGN, ...over }} groups={groups} otherActive={otherActive} canAdminister />);

describe("CampaignClient — detail inventarizace podle stavu", () => {
  it("probíhající: hlavička se stavem a datem, údaje, Uzavřít jako jediná hlavní akce (zakázaná s důvodem)", () => {
    const out = detail();
    expect(out).toMatch(/<h1[^>]*>Inventarizace 2026<\/h1>/);
    const text = textOf(out);
    expect(text).toContain("k datu 31. 12. 2026");
    expect(classesOf(badgeWithText(out, "Probíhá"))).toContain("bg-[var(--mj-warning-soft)]");
    expect(out).toContain('href="/equipment/inventarizace"');
    expect(text).toContain("Přehled inventarizací");
    expect(text).toContain("Odpovědná za provedení inventarizace");
    expect(text).toContain("Jana Ukázková");
    expect(text).toContain("Zahájení / ukončení");
    expect(text).toContain("– probíhá");
    expect(text).toContain("1 celkem · probíhá 0 · odevzdáno 1 · schváleno 0");
    expect(text).toContain("Pozor na sklad.");
    const close = buttonWithText(out, "Uzavřít inventarizaci…");
    expect(close).toContain("disabled");
    expect(primaryButtons(out)).toEqual([close]);
    expect(buttonWithText(out, "Spustit inventarizaci…")).toBeUndefined();
    expect(findForbiddenClasses(out)).toEqual([]);
  });

  it("připravená: Spustit jako hlavní akce; jiná probíhající ji blokuje s odkazem", () => {
    const out = detail({ status: "draft", startedAt: null }, [], { id: 9, name: "Starší inventarizace" });
    const start = buttonWithText(out, "Spustit inventarizaci…");
    expect(classesOf(start)).toContain(PRIMARY_BG);
    expect(start).toContain("disabled");
    expect(textOf(out)).toContain("Spustit ji lze až po uzavření probíhající inventarizace.");
    expect(out).toContain('href="/equipment/inventarizace/9"');
    expect(textOf(out)).toContain("Otevřít „Starší inventarizace“");
    expect(textOf(out)).toContain("Nezahájeno");
    expect(textOf(out)).toContain("Inventury skupin vzniknou spuštěním inventarizace.");
    expect(buttonWithText(out, "Uzavřít inventarizaci…")).toBeUndefined();
    expect(primaryButtons(out)).toHaveLength(1);
  });

  it("uzavřená: bez akcí spuštění a uzavření, souhrnný soupis zůstává", () => {
    const approved = { ...GROUP, status: "approved", approvedAt: "2026-12-12T10:00:00.000Z", approvedByName: "Jana Ukázková" };
    const out = detail({ status: "closed", closedAt: "2026-12-20T10:00:00.000Z" }, [approved]);
    expect(buttonWithText(out, "Uzavřít inventarizaci…")).toBeUndefined();
    expect(buttonWithText(out, "Spustit inventarizaci…")).toBeUndefined();
    expect(textOf(out)).toContain("Souhrnný soupis");
    expect(out).toContain('href="/api/equipment/inventory-campaigns/3/report?kind=');
  });
});

describe("CampaignGroupRow — inventura skupiny v detailu", () => {
  const row = (group: CampaignGroup, campaignStatus = "active") =>
    html(
      <ul>
        <CampaignGroupRow group={group} campaignStatus={campaignStatus} onApprove={() => undefined} onReturn={() => undefined} />
      </ul>,
    );

  it("odevzdaná v probíhající: odkaz na inventuru, údaje, Vrátit k doplnění… a Schválit… (sekundární, ne červená)", () => {
    const out = row(GROUP);
    expect(out).toContain('href="/equipment/inventura/41"');
    const text = textOf(out);
    expect(text).toContain("Nábytek");
    expect(text).toContain("Odevzdaná");
    expect(text).toContain("Zodpovídá: Petr Vzorový");
    expect(text).toContain("Fyzicky skenem");
    expect(text).toContain("Nalezeno 12 / 14");
    expect(text).toContain("Rozdíly: 2");
    expect(text).toMatch(/Odevzdáno 8\. 12\. 2026[^()]*\(Petr Vzorový\)/);
    expect(text).toContain("Dříve vráceno s poznámkou: Doplňte vysvětlení");
    expect(buttonWithText(out, "Vrátit k doplnění…")).toBeDefined();
    const approve = buttonWithText(out, "Schválit…");
    expect(approve).toBeDefined();
    expect(classesOf(approve)).not.toContain(PRIMARY_BG);
    // soupis a rozdíly před schválením jako náhled
    expect(out).toContain('href="/api/equipment/inventories/41/report?kind=');
    expect(text).toContain("(náhled)");
  });

  it("probíhající s poznámkou: „Vráceno k doplnění:“; bez akcí schválení", () => {
    const out = row({ ...GROUP, status: "in_progress", submittedAt: null, submittedByName: null });
    expect(textOf(out)).toContain("Vráceno k doplnění: Doplňte vysvětlení");
    expect(buttonWithText(out, "Schválit…")).toBeUndefined();
    expect(buttonWithText(out, "Vrátit k doplnění…")).toBeUndefined();
  });

  it("bez zodpovědné osoby: neurčeno; v markupu žádná zakázaná třída", () => {
    const out = row({ ...GROUP, responsibleName: null });
    expect(textOf(out)).toContain("Zodpovídá: neurčeno");
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});

describe("CampaignDialogs", () => {
  it("ReturnDialog: pole poznámky sady s chybou u pole, počítadlem znaků a chybou dialogu", () => {
    const out = html(
      <ReturnDialog
        group={GROUP}
        note="Chybí "
        onNoteChange={() => undefined}
        busy={false}
        error="Inventuru se nepodařilo vrátit."
        noteError="Napište, co je potřeba doplnit."
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(out).toMatch(/<label[^>]*for="return-note"[^>]*>Co je potřeba doplnit<\/label>/);
    const area = tags(out, "textarea").find((t) => t.includes('id="return-note"'));
    expect(area).toContain('aria-invalid="true"');
    expect(area).toContain("return-note-error");
    expect(area).toMatch(/maxlength="500"/i);
    expect(textOf(out)).toContain("5 / 500 znaků");
    expect(textOf(out)).toContain("Napište, co je potřeba doplnit.");
    expect(textOf(out)).toContain("Inventuru se nepodařilo vrátit.");
    expect(textOf(out)).toContain("zodpovědná osoba (Petr Vzorový) dostane upozornění s vaší poznámkou.");
    expect(findForbiddenClasses(out)).toEqual([]);
  });

  it("ApproveDialog: souhrn a odkaz na rozdíly", () => {
    const out = html(<ApproveDialog group={GROUP} busy={false} error="" onConfirm={() => undefined} onCancel={() => undefined} />);
    expect(textOf(out)).toContain("Nalezeno 12 z 14, rozdíly: 2.");
    expect(out).toContain('href="/equipment/inventura/41"');
    expect(textOf(out)).toContain("Zkontrolovat rozdíly a vysvětlení");
    expect(findForbiddenClasses(out)).toEqual([]);
  });
});
