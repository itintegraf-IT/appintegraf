import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Detail položky (`/equipment/[id]`) v novém vzhledu (Task 9 vlny 1).
 *
 * Stránka je async server komponenta: test podvrhne `auth`, Prisma, oprávnění a historii položky,
 * zavolá stránku a výsledný strom vyrenderuje přes renderToStaticMarkup (klientské komponenty bez
 * efektů). Kontrolují se akce podle oprávnění, cíle odkazů, jediná primární akce a zachované texty.
 * Interakce testuje Playwright (e2e/majetek-ui.spec.ts).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/equipment/1",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const state = vi.hoisted(() => ({
  item: null as Record<string, unknown> | null,
  canRead: true,
  canWrite: true,
  canAdmin: true,
  canManage: true,
  blockReason: null as string | null,
}));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "7" } }) }));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment_items: { findUnique: async () => state.item },
    equipment_rooms: {
      findMany: async () => [
        { id: 1, code: "R01", name: "Kancelář A" },
        { id: 2, code: "R02", name: "Sklad B" },
      ],
    },
  },
}));
vi.mock("@/lib/equipment/access", () => ({
  canReadEquipment: async () => state.canRead,
  canWriteEquipment: async () => state.canWrite,
  canAdministerEquipment: async () => state.canAdmin,
  canManageRegister: async () => state.canManage,
}));
vi.mock("@/lib/equipment/item-history", () => ({
  getItemHistoryCounts: async () => ({}),
  itemDeleteBlockReason: () => state.blockReason,
}));

import { formatEquipmentPrice } from "@/lib/equipment/format-price";

import { EquipmentDocumentsPanel } from "../_components/EquipmentDocumentsPanel";
import { EquipmentPhotoGallery } from "../_components/EquipmentPhotoGallery";
import { EquipmentResponsibleEditor } from "../_components/EquipmentResponsibleEditor";
import { EquipmentTransferModal } from "../_components/EquipmentTransferModal";
import { LabelPrintButton } from "../_components/LabelPrintButton";
import { buttonClasses } from "../_components/ui/Button";
import { DeleteItemButton } from "./DeleteItemButton";
import { EquipmentAssignClient } from "./EquipmentAssignClient";
import EquipmentViewPage from "./page";

const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Třída primárního tlačítka sady (podle ní se počítají červené akce). */
const PRIMARY_MARK = "bg-[var(--mj-action,var(--mj-primary))]";

function baseItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 1,
    name: "Notebook testovací",
    asset_tag: "100812",
    qr_code: "Q-100812",
    status: "přiřazeno",
    category_id: 3,
    room_id: 1,
    location: null,
    brand: "Značka",
    model: "Model X",
    serial_number: "SN-1",
    quantity: 1,
    purchase_price: 28490,
    purchase_date: new Date("2025-02-03T00:00:00Z"),
    supplier: "Dodavatel s.r.o.",
    invoice_number: "FV-1",
    warranty_until: null,
    last_service_at: null,
    in_service_date: new Date("2025-02-03T00:00:00Z"),
    cost_center: null,
    gl_account: "501700",
    disposal_document: null,
    origin_note: "Převzato ze soupisu.",
    description: "Popis kusu",
    notes: null,
    disposal_reason: null,
    disposed_at: null,
    label_printed_at: new Date("2026-10-14T10:00:00Z"),
    created_at: new Date("2025-02-03T00:00:00Z"),
    equipment_categories: {
      id: 3,
      name: "Výpočetní technika",
      responsible_user_id: null,
      users_responsible: null,
    },
    equipment_rooms: { id: 1, code: "R01", name: "Kancelář A" },
    location_history: [
      {
        id: 55,
        source: "scan",
        transferred_at: new Date("2026-10-14T10:00:00Z"),
        room_from: { code: "R02", name: "Sklad B" },
        room_to: { code: "R01", name: "Kancelář A" },
        users: { first_name: "Jan", last_name: "Testovací" },
      },
      {
        id: 54,
        source: "import",
        transferred_at: new Date("2026-09-30T10:00:00Z"),
        room_from: null,
        room_to: { code: "R02", name: "Sklad B" },
        users: { first_name: "Eva", last_name: "Zkušební" },
      },
    ],
    equipment_assignments: [
      {
        id: 900,
        assigned_at: new Date("2026-10-14T10:00:00Z"),
        users_equipment_assignments_user_idTousers: { first_name: "Petr", last_name: "Držitel" },
      },
    ],
    ...overrides,
  };
}

async function renderPage(): Promise<string> {
  const el = await EquipmentViewPage({ params: Promise.resolve({ id: "1" }) });
  return html(el);
}

const countOf = (markup: string, needle: string) => markup.split(needle).length - 1;

/** Markup obrazovky bez obsahu zavřených dialogů (plovoucí vrstvy mají vlastní hlavní akci). */
const screenOnly = (markup: string) => markup.replace(/<dialog[\s\S]*?<\/dialog>/g, "");

/** Třídy jako v markupu (`&` → `&amp;`). */
const esc = (classes: string) => classes.replace(/&/g, "&amp;");

beforeEach(() => {
  state.item = baseItem();
  state.canRead = true;
  state.canWrite = true;
  state.canAdmin = true;
  state.canManage = true;
  state.blockReason = null;
});

describe("detail položky — hlavička a akce", () => {
  it("jediná primární akce je Upravit s dnešním cílem", async () => {
    const m = screenOnly(await renderPage());
    expect(countOf(m, PRIMARY_MARK)).toBe(1);
    expect(m).toMatch(new RegExp(`<a[^>]*class="[^"]*${PRIMARY_MARK.replace(/[[\]()]/g, "\\$&")}[^"]*"[^>]*href="/equipment/1/edit"`));
  });

  it("zachová všechny akce správce: Tisk štítku, Přesunout, Smazat, Upravit a Zpět", async () => {
    const m = await renderPage();
    for (const text of ["Tisk štítku", "Přesunout", "Smazat", "Upravit", "Zpět"]) expect(m).toContain(text);
    expect(m).toContain('href="/equipment"');
    expect(m).toContain("Štítek vytištěn");
    expect(m).toContain("Označit jako nevytištěný");
  });

  it("bez práva zápisu: žádné Upravit, Přesunout ani primární akce; bez admina žádné Smazat", async () => {
    state.canWrite = false;
    state.canAdmin = false;
    const m = await renderPage();
    expect(m).not.toContain("/equipment/1/edit");
    expect(m).not.toContain("Přesunout");
    expect(m).not.toContain(">Smazat<");
    expect(m).not.toContain("Označit jako nevytištěný");
    expect(countOf(screenOnly(m), PRIMARY_MARK)).toBe(0);
    expect(m).toContain("Tisk štítku");
  });

  it("Tisk štítku jen s QR kódem; Přesunout ne u vyřazené položky", async () => {
    state.item = baseItem({ qr_code: null, status: "vyřazeno", equipment_assignments: [] });
    const m = await renderPage();
    expect(m).not.toContain("Tisk štítku");
    expect(m).not.toContain("Přesunout");
    expect(m).toContain("Doklad k vyřazení");
  });

  it("hlavička: inv. číslo, skupina, název, stav jako Badge, místnost a cena", async () => {
    const m = await renderPage();
    expect(m).toContain("Inv. č. <span");
    expect(m).toContain(">100812</span> · Výpočetní technika");
    expect(m).toMatch(/<h1[^>]*>Notebook testovací<\/h1>/);
    expect(m).toContain("bg-[var(--mj-info-soft)]");
    expect(m).toContain(formatEquipmentPrice(28490));
  });

  it("bez místnosti a umístění hlavička místnost vynechá, Přehled ukáže „—“", async () => {
    state.item = baseItem({ equipment_rooms: null, location: null, room_id: null });
    const m = await renderPage();
    expect(m).not.toContain("<span>—</span>");
    expect(m).toMatch(/<dt[^>]*>Místnost<\/dt><dd[^>]*>—<\/dd>/);
    state.item = baseItem({ equipment_rooms: null, location: "Chodba u vrátnice", room_id: null });
    expect(await renderPage()).toContain("<span>Chodba u vrátnice</span>");
  });

  it("bez inventárního čísla text jako dřív", async () => {
    state.item = baseItem({ asset_tag: null });
    expect(await renderPage()).toContain("Bez inventárního čísla");
  });
});

describe("detail položky — údaje", () => {
  it("Přehled a Nákup a hodnota jako KeyValue s dnešními poli v dnešním pořadí", async () => {
    const m = await renderPage();
    const labels = [...m.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((x) => x[1]);
    expect(labels.slice(0, 7)).toEqual([
      "Značka / model",
      "Sériové číslo",
      "Inventární č. / QR",
      "Skupina",
      "Místnost",
      "Status",
      "Pořizovací cena",
    ]);
    expect(labels.slice(7, 17)).toEqual([
      "Datum nákupu",
      "Pořizovací cena",
      "Dodavatel",
      "Číslo faktury",
      "Záruka do",
      "Poslední servis",
      "Stáří",
      "Datum zařazení",
      "Středisko",
      "Účet",
    ]);
    expect(m).toContain("Přiřazeno");
    expect(m).toContain("Od");
    expect(m).toContain("Popis");
  });

  it("Množství jen nad 1 ks", async () => {
    state.item = baseItem({ quantity: 4 });
    expect(await renderPage()).toContain("4 ks");
  });

  it("Původ záznamu jen pro správu evidence", async () => {
    expect(await renderPage()).toContain("Původ záznamu");
    state.canManage = false;
    expect(await renderPage()).not.toContain("Původ záznamu");
  });

  it("Poznámky a vyřazení jen s popisem, poznámkou nebo důvodem vyřazení", async () => {
    expect(await renderPage()).toContain("Poznámky a vyřazení");
    state.item = baseItem({ description: null });
    expect(await renderPage()).not.toContain("Poznámky a vyřazení");
    state.item = baseItem({
      description: null,
      disposal_reason: "Nefunkční",
      disposed_at: new Date("2026-11-18T00:00:00Z"),
    });
    const m = await renderPage();
    expect(m).toContain("Poznámky a vyřazení");
    expect(m).toContain("Vyřazeno");
    expect(m).toContain("– Nefunkční");
  });
});

describe("detail položky — historie přesunů", () => {
  it("tabulka se sloupci a odkazem na protokol jen u přesunů s protokolem", async () => {
    const m = await renderPage();
    expect(m).toContain("<table");
    for (const th of ["Datum", "Odkud", "Kam", "Způsob", "Zapsal"]) expect(m).toMatch(new RegExp(`<th[^>]*>${th}</th>`));
    expect(m).toContain('href="/equipment/protokol/presun-mistnosti?historyId=55"');
    expect(m).not.toContain("historyId=54");
    expect(m).toContain("R01 – Kancelář A");
    expect(m).toContain("Testovací Jan");
    expect(m).toContain("Sken");
    expect(m).toContain("Z původní evidence");
  });

  it("prázdný stav", async () => {
    state.item = baseItem({ location_history: [] });
    const m = await renderPage();
    expect(m).toContain("Zatím bez přesunů.");
    expect(m).not.toContain("<table");
  });
});

describe("detail položky — pravý sloupec", () => {
  it("kód, držitel s protokoly, zodpovědná osoba a vysvětlivka", async () => {
    const m = await renderPage();
    expect(m).toContain("/api/equipment/qr?code=Q-100812");
    expect(m).toContain('href="/equipment/protokol/predani?assignmentId=900"');
    expect(m).toContain('href="/equipment/protokol/vraceni?assignmentId=900"');
    expect(m).toContain("Vrátit vybavení");
    expect(m).toContain("Zodpovědná osoba (skupina)");
    expect(m).toContain("Držitel je osoba, která má tento kus u sebe.");
  });
});

describe("komponenty detailu v sadě", () => {
  it("EquipmentAssignClient: Přiřadit držiteli jako tlačítko sady, ne primární", () => {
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
    expect(m).toContain("Přiřadit držiteli");
    expect(m).not.toContain(PRIMARY_MARK);
    expect(m).toMatch(/<h2[^>]*>Držitel<\/h2>/);
  });

  it("EquipmentAssignClient: bez práv a bez držitele nic nevykreslí", () => {
    const m = html(
      <EquipmentAssignClient
        equipmentId={1}
        assignmentId={null}
        status="skladem"
        canAssign={false}
        canReturn={false}
        assignedTo={null}
        assignedAt={null}
      />,
    );
    expect(m).toBe("");
  });

  it("DeleteItemButton: varianta danger", () => {
    const m = html(<DeleteItemButton equipmentId={1} itemName="X" blockReason={null} />);
    expect(m).toContain(esc(buttonClasses({ variant: "danger" })));
    expect(m).toContain("Smazat");
  });

  it("EquipmentTransferModal: výchozí spouštěč je tlačítko sady, vlastní třída má přednost", () => {
    const m = html(<EquipmentTransferModal equipmentId={1} rooms={[]} currentRoomId={null} />);
    expect(m).toContain(`class="${esc(buttonClasses({ variant: "secondary" }))}"`);
    expect(m).toContain(">Přesunout</button>");
    const own = html(<EquipmentTransferModal equipmentId={1} rooms={[]} currentRoomId={null} triggerClassName="vlastni" triggerLabel="Jinam" />);
    expect(own).toContain('class="vlastni"');
    expect(own).toContain(">Jinam</button>");
  });

  it("EquipmentPhotoGallery: karta Fotogalerie, nahrávání jen s právem zápisu", () => {
    const w = html(<EquipmentPhotoGallery equipmentId={1} canWrite />);
    expect(w).toMatch(/<h2[^>]*>Fotogalerie<\/h2>/);
    expect(w).toContain("Vybrat soubory");
    expect(w).toContain("Vyfotit");
    expect(w).toContain('capture="environment"');
    expect(w).toContain("Zatím bez fotek.");
    const r = html(<EquipmentPhotoGallery equipmentId={1} canWrite={false} />);
    expect(r).not.toContain("Vybrat soubory");
  });

  it("EquipmentDocumentsPanel: typ dokumentu a Nahrát soubor bez primární barvy", () => {
    const w = html(<EquipmentDocumentsPanel equipmentId={1} canWrite />);
    expect(w).toMatch(/<h2[^>]*>Dokumenty<\/h2>/);
    expect(w).toContain('for="equipment-doc-type"');
    expect(w).toContain("Nahrát soubor");
    expect(screenOnly(w)).not.toContain(PRIMARY_MARK);
    expect(w).toContain("Zatím bez dokumentů.");
    expect(html(<EquipmentDocumentsPanel equipmentId={1} canWrite={false} />)).not.toContain("Nahrát soubor");
  });

  it("EquipmentResponsibleEditor: jen čtení i editace s popiskem", () => {
    const ro = html(
      <EquipmentResponsibleEditor categoryId={3} categoryName="Sk" currentUserId={null} currentPerson={null} canEdit={false} />,
    );
    expect(ro).toContain("Zodpovědná osoba (skupina)");
    expect(ro).toContain("— Bez zodpovědné osoby");
    const ed = html(
      <EquipmentResponsibleEditor categoryId={3} categoryName="Sk" currentUserId={null} currentPerson={null} canEdit />,
    );
    expect(ed).toContain('for="responsible-3"');
    expect(ed).toContain("Platí pro celou skupinu Sk");
  });

  it("LabelPrintButton: Tisk štítku jako tlačítko sady", () => {
    const m = html(<LabelPrintButton kind="item" id={1} printedAt={null} canConfirm />);
    expect(m).toContain(esc(buttonClasses({})));
    expect(m).toContain("Tisk štítku");
    expect(m).not.toContain("Štítek vytištěn");
  });
});
