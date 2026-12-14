import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { findForbiddenClasses, forbiddenClassesInFiles, listSourceFiles, stripComments } from "./igis-classes";

/**
 * Strážní test přestavěných stránek: žádné třídy, které `app/globals.css` přemapuje na barvy IGIS
 * (`bg-white`, `bg-gray-*`, `text-gray-*`, `border-gray-*`, `red-*`…), žádné `dark:`, `focus:ring` ani hex.
 *
 * Každý task redesignu přidá do `REBUILT_FILES` soubory, které přestavěl.
 */

const MODULE_DIR = path.resolve(__dirname, "..");

/** Přestavěné soubory (cesty od `app/(dashboard)/equipment`). */
const REBUILT_FILES: Record<string, string[]> = {
  "Task 8 — Přehled evidence": [
    "page.tsx",
    "EquipmentListClient.tsx",
    "EquipmentRequestsTab.tsx",
    "EquipmentTableActions.tsx",
    "_components/EquipmentCodeBadge.tsx",
    "_components/EquipmentFilterCombobox.tsx",
    "_components/overview-links.ts",
    "_components/status-tone.ts",
    "_components/ui/Segmented.tsx",
  ],
  "Task 9 — Detail položky": [
    "[id]/page.tsx",
    "[id]/EquipmentAssignClient.tsx",
    "[id]/DeleteItemButton.tsx",
    "_components/EquipmentTransferModal.tsx",
    "_components/EquipmentPhotoGallery.tsx",
    "_components/EquipmentDocumentsPanel.tsx",
    "_components/EquipmentResponsibleEditor.tsx",
    "_components/LabelPrintButton.tsx",
  ],
  "Task 10 — Formuláře položky": [
    "add/page.tsx",
    "add/AddEquipmentForm.tsx",
    "[id]/edit/page.tsx",
    "[id]/edit/EditEquipmentForm.tsx",
    "_components/FormLayout.tsx",
    "_components/LabelPrintDialog.tsx",
  ],
  // `plan/canvas-colors.ts` (barvy kreslení plátna půdorysu, beze změny) v seznamu záměrně není:
  // jsou to data pro SVG a `<input type="color">`, ne třídy vzhledu, a hex tam být musí.
  "Task 11 — Místnosti a půdorys": [
    "rooms/page.tsx",
    "rooms/RoomsClient.tsx",
    "rooms/RoomRowActions.tsx",
    "rooms/[id]/page.tsx",
    "rooms/[id]/RoomDetailView.tsx",
    "plan/page.tsx",
    "plan/FloorPlanClient.tsx",
    "plan/assign-panel.ts",
  ],
  "Task 12 — Terénní obrazovky (Sken, Přesun, /q)": [
    "scan/page.tsx",
    "presun/page.tsx",
    "../q/[code]/page.tsx",
    "_components/QrCameraReader.tsx",
    "_components/MovementNotifyCheckbox.tsx",
    "_components/TerrainScreen.tsx",
  ],
  // `protokol/presun-mistnosti/page.tsx` v seznamu záměrně není: tištěný list (beze změny, otisk hlídá
  // protokol/protokol.test.tsx) má v inline stylu podpisových linek `#000`. Starší `protokol/ProtocolPrintBar.tsx`
  // zůstává beze změny pro Personalistiku (mimo obal Majetku) a do seznamu také nepatří.
  "Task 13 — Přiřazení a obrazovky protokolů": [
    "prirazeni/page.tsx",
    "EquipmentPrirazeniClient.tsx",
    "protokol/ProtocolToolbar.tsx",
    "protokol/ProtocolPaper.tsx",
    "protokol/predani/page.tsx",
    "protokol/vraceni/page.tsx",
  ],
  "Task 14 — Inventura a inventarizace": [
    "inventura/page.tsx",
    "inventura/InventuraClient.tsx",
    "inventura/[id]/page.tsx",
    "inventura/[id]/InventoryFieldClient.tsx",
    "inventura/[id]/RoomsPanel.tsx",
    "inventura/[id]/FieldUi.tsx",
    "inventura/[id]/FieldDialogs.tsx",
    "inventura/[id]/DifferencesPanel.tsx",
    "inventura/[id]/DocumentPanel.tsx",
    "inventarizace/page.tsx",
    "inventarizace/CampaignListClient.tsx",
    "inventarizace/CampaignCreateForm.tsx",
    "inventarizace/[id]/page.tsx",
    "inventarizace/[id]/CampaignClient.tsx",
    "inventarizace/[id]/CampaignGroupRow.tsx",
    "inventarizace/[id]/CampaignDialogs.tsx",
  ],
  "Task 15 — Nastavení a import": [
    "settings/_components/SettingsShell.tsx",
    "settings/_components/settings-nav.ts",
    "settings/page.tsx",
    "settings/numbering/page.tsx",
    "settings/numbering/NumberingSettingsClient.tsx",
    "settings/access/page.tsx",
    "settings/access/AccessSettingsClient.tsx",
    "settings/categories/page.tsx",
    "settings/categories/CategoriesSettingsClient.tsx",
    "settings/labels/page.tsx",
    "settings/labels/LabelsSettingsClient.tsx",
    "settings/notifications/page.tsx",
    "settings/notifications/NotificationsSettingsClient.tsx",
    "settings/qr-pool/page.tsx",
    "settings/_components/SettingsNotice.tsx",
    "settings/ceny/page.tsx",
    "settings/ceny/PriceImportClient.tsx",
    "settings/ceny/PriceImportPreview.tsx",
    "settings/prevzeti/page.tsx",
    "settings/prevzeti/BaselineImportClient.tsx",
    "settings/prevzeti/BaselineImportPreview.tsx",
    "settings/data-prep/page.tsx",
    "settings/data-prep/DataPrepClient.tsx",
    "import/layout.tsx",
    "import/page.tsx",
    "import/ImportPreviewBox.tsx",
  ],
  // Veřejná stránka požadavku leží mimo modul (app/public), cesty jsou proto relativní o dvě úrovně výš.
  "Task 16 — Reporty a veřejný formulář požadavku": [
    "reporty/page.tsx",
    "reporty/ReportSummary.tsx",
    "../../public/equipment-request/page.tsx",
    "../../public/equipment-request/PublicEquipmentRequestForm.tsx",
  ],
};

describe("findForbiddenClasses", () => {
  it("najde barvy palety Tailwindu i s variantami a průhledností", () => {
    expect(findForbiddenClasses('className="bg-white text-gray-700 hover:bg-gray-50"')).toEqual([
      "bg-white",
      "text-gray-700",
      "hover:bg-gray-50",
    ]);
    expect(findForbiddenClasses('"border-red-200 bg-red-50/50 ring-2 ring-blue-200"')).toEqual([
      "border-red-200",
      "bg-red-50/50",
      "ring-blue-200",
    ]);
    expect(findForbiddenClasses('"text-amber-600 bg-green-600 divide-gray-100 border-t-gray-100"')).toEqual([
      "text-amber-600",
      "bg-green-600",
      "divide-gray-100",
      "border-t-gray-100",
    ]);
  });

  it("najde dark:, focus:ring a hex barvy", () => {
    expect(findForbiddenClasses('"dark:bg-zinc-900 focus:ring-2 bg-[#FFFFFF] text-[#fff]"')).toEqual(
      expect.arrayContaining(["dark:bg-zinc-900", "focus:ring-2", "#FFFFFF", "#fff"]),
    );
  });

  it("propustí proměnné --mj-*, neutrální utility a komentáře", () => {
    expect(
      findForbiddenClasses(
        '"bg-[var(--mj-surface-raised)] border-[color:var(--mj-line)] text-[var(--mj-ink-muted)] whitespace-nowrap text-right"',
      ),
    ).toEqual([]);
    expect(findForbiddenClasses('/** dřív `bg-white text-gray-600` */\n// hover:bg-gray-50\nconst x = 1;')).toEqual([]);
    expect(findForbiddenClasses("<span>#{r.id}</span>")).toEqual([]);
  });

  it("stripComments ponechá kód kolem komentářů", () => {
    expect(stripComments('a /* b */ c\n  // d\ne')).toBe("a  c\n\ne");
  });
});

describe("přestavěné stránky modulu bez barev IGIS", () => {
  for (const [task, files] of Object.entries(REBUILT_FILES)) {
    it(`${task}: žádná zakázaná třída ani barva`, () => {
      const offenders = forbiddenClassesInFiles(files.map((f) => path.join(MODULE_DIR, f)), (file) =>
        readFileSync(file, "utf8"),
      );
      expect(offenders.map((o) => `${path.relative(MODULE_DIR, o.file)}: ${o.found.join(", ")}`)).toEqual([]);
    });
  }
});

describe("textové odkazy na hover nemění barvu na --mj-primary-hover", () => {
  // Tmavší červená #AD0010 má na tmavém povrchu kontrast ~2,2 : 1. Odkaz v textu na hover zůstává
  // --mj-primary-text a zvýrazní se podtržením (tlačítka s plným pozadím používají hover pozadí, ne text).
  it("žádný soubor modulu nepoužívá hover:text-[var(--mj-primary-hover)]", () => {
    const dirs = [MODULE_DIR, path.resolve(MODULE_DIR, "../q"), path.resolve(MODULE_DIR, "../../public/equipment-request")];
    const files = dirs.flatMap((dir) => listSourceFiles(dir, (d) => readdirSync(d, { withFileTypes: true }), path.join));
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.filter((file) => readFileSync(file, "utf8").includes("hover:text-[var(--mj-primary-hover)]"));
    expect(offenders.map((file) => path.relative(MODULE_DIR, file))).toEqual([]);
  });
});
