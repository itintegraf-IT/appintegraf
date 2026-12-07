# Majetek — Inventura v2 (vlna 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inventarizace drobného majetku po skupinách (zodpovědný za skupinu prochází celou firmu) se skenem místností, odevzdáním, schválením se snímkem a inventurním soupisem § 30 v PDF/XLSX; ceny z ABRA Gen.

**Architecture:** Nad stávající inventurou skupiny (`equipment_inventories`, `scope_type = "category"`) přibude inventarizace (`equipment_inventory_campaigns`) a relace místností. Veškerá rozhodovací logika je v čistých funkcích v `lib/equipment/` s unit testy; routy v `app/api/equipment/**` jen ověří oprávnění, načtou data, zavolají čistou funkci a zapíšou v transakci s auditem. Soupis se po schválení tiskne jen ze zmrazeného snímku řádků.

**Tech Stack:** Next.js (App Router, REST routes, žádné Server Actions) · Prisma 7 + MariaDB 10.11 (lokálně MySQL 8) · Vitest · `pdf-lib` přes `setupPdfWithFonts` · `xlsx` · `html5-qrcode` · Tailwind tokeny z `app/globals.css` · `lucide-react`.

**Spec:** `docs/superpowers/specs/2026-12-06-majetek-inventura-v2-design.md` (schváleno 7. 12. 2026 včetně: podpis rukou na PDF, zápis místnosti u položky bez místnosti jako výjimka, úprava `prisma/schema.prisma`).

## Global Constraints

- Pravidla modulu `lib/equipment/CLAUDE.md` platí celá; níže jen ta, na která tento plán nejčastěji narazí.
- Oprávnění výhradně přes `lib/equipment/access.ts`. Správa inventarizace = `canManageRegister`; práce na inventuře skupiny = `canWriteEquipment(userId, inventory.scope_id)` (zahrnuje aktuálního zodpovědného i správu).
- Každá route: `auth()` → 401 `{ error: "Neautorizováno" }` → oprávnění → 403 `{ error: "Nemáte oprávnění" }`; chyby česky, nikdy `e.message` klientovi; neplatný vstup 400 s `field`.
- Každá mutace: `prisma.$transaction` + audit `logEquipmentAudit(params, tx)` se starými i novými hodnotami.
- Sdílené soubory: mění se jen `prisma/schema.prisma` (nové modely `equipment_*`, nové sloupce v `equipment_inventories` / `equipment_inventory_lines`, zpětné relace v `users` a `equipment_rooms`). Jediná další změna sdíleného souboru: nová hodnota `PRISMA_CACHE_KEY` v `lib/db.ts` (nutná po změně schématu). Nic jiného sdíleného (`lib/auth-utils.ts`, `Sidebar.tsx` …).
- Migrace: jedna idempotentní SQL `prisma/migrations/20261207120000_equipment_inventory_v2/migration.sql` (vzor `20261003120000_equipment_label_printing`: `INFORMATION_SCHEMA` + `PREPARE`, žádné `ADD COLUMN IF NOT EXISTS`), přidaná na konec `SQL_PATHS` v `scripts/run-equipment-migrations.mjs`.
- Stavy inventury skupiny: `in_progress` → `submitted` → `approved`; `submitted` → `in_progress` při vrácení. Starý stav `completed` zůstává jen pro inventury bez `campaign_id`.
- Stavy inventarizace: `draft` → `active` → `closed`.
- Stavy řádku: `missing` / `found` / `unexpected` (nalezeno jinde) / `extra` (mimo seznam). Způsob zjištění `found_method`: `scan` / `manual` / `document`.
- UI texty česky; interní kódy se nezobrazují. Popisky stavů: Chybí · Nalezeno · Nalezeno jinde · Navíc · Ověřeno dokladem.
- Terénní obrazovky mobile-first (cíle ≥ 44 px, stav vždy ikona + text), požadavky přes `fieldFetch` + `fieldFetchErrorMessage`, žádné `window.confirm`, jen tokeny (`bg-card`, `text-muted-foreground`, …).
- Vodoznak náhledu soupisu: přesně `NÁHLED — neschváleno`.
- Testy: Vitest vedle souboru; po každém úkolu `npx vitest run lib/equipment` a `npx tsc --noEmit` (s `NODE_OPTIONS=--max-old-space-size=6144`). Testy proti DB s načteným `.env` (`set -a; . ./.env; set +a`).
- Ověření v běžící appce ve worktree na portu 3100 (ne ve složce repa — Vojtův dev server), mobil 390×844.
- Repo je veřejné: žádná data, jména ani dumpy v testech a commitech.

## Review Focus

1. **Souběžné skeny / sken po odevzdání:** dva telefony v jedné inventuře nebo sken po `submit` → zápis jen ve stavu `in_progress` pod zámkem řádku inventury, jinak 409 „Inventura je odevzdaná“; opakovaný sken nic nezdvojí. Test v Task 4.
2. **Změna položky po schválení:** přesun, nová cena nebo přejmenování po `approved` nesmí změnit soupis → soupis jen ze `snapshot`. Test v Task 5 a 7.
3. **Prázdná místnost:** sken QR místnosti, kde skupina nemá nic očekávaného → relace se otevře se zprávou „Z vaší skupiny tu nic být nemá“, skenování dál funguje (nalezeno jinde / navíc). Test v Task 4.
4. **Výpadek sítě / vypršené přihlášení během skenu:** klient ukáže `fieldFetchErrorMessage`, opakování skenu je idempotentní (už nalezeno). Test idempotence v Task 4, UI v Task 6.
5. **Počítané položky:** zjištěný počet 0 = chybí; počet větší než evidovaný = rozdíl „navíc“ v protokolu; záporné nebo necelé číslo → 400. Test v Task 2 a 7.

---

## File Structure

| Soubor | Odpovědnost |
|---|---|
| `prisma/migrations/20261207120000_equipment_inventory_v2/migration.sql` | nové tabulky a sloupce |
| `lib/equipment/inventory-campaign.ts` | čisté: plán inventur skupin, kdy jde uzavřít inventarizace |
| `lib/equipment/inventory-workflow.ts` | čisté: přechody stavů, překážky odevzdání |
| `lib/equipment/inventory-field.ts` | čisté: rozhodnutí o skenu v terénu, validace počtu |
| `lib/equipment/inventory-snapshot.ts` | čisté: snímek řádku |
| `lib/equipment/inventory-report/model.ts` | čisté: model soupisu a protokolu rozdílů |
| `lib/equipment/inventory-report/pdf.ts` · `xlsx.ts` | vykreslení modelu |
| `lib/equipment/price-import.ts` | čisté: čtení exportu z Gen a plán párování cen |
| `app/api/equipment/inventory-campaigns/route.ts` · `[id]/route.ts` | inventarizace |
| `app/api/equipment/inventories/[id]/field/route.ts` | terén |
| `app/api/equipment/inventories/[id]/review/route.ts` | rozdíly, odevzdání, vrácení, schválení |
| `app/api/equipment/inventories/[id]/report/route.ts` · `inventory-campaigns/[id]/report/route.ts` | soupis |
| `app/api/equipment/price-import/route.ts` | import cen |
| `app/(dashboard)/equipment/_components/QrCameraReader.tsx` | kamera + `createScanGate`, sdílená skenerem i inventurou |
| `app/(dashboard)/equipment/inventarizace/**` | obrazovky správce |
| `app/(dashboard)/equipment/inventura/[id]/**` | terénní obrazovka inventury skupiny |
| `app/(dashboard)/equipment/settings/ceny/**` | import cen |

---

### Task 1: Datový model

**Files:**
- Create: `prisma/migrations/20261207120000_equipment_inventory_v2/migration.sql`
- Modify: `prisma/schema.prisma` (modely `equipment_inventories`, `equipment_inventory_lines`, nové modely, zpětné relace v `users`, `equipment_rooms`)
- Modify: `scripts/run-equipment-migrations.mjs:16` (`SQL_PATHS`)
- Modify: `lib/equipment/transfer-source.ts` (konstanta)
- Modify: `lib/db.ts` jen `PRISMA_CACHE_KEY` (jediná povolená změna toho souboru — nová hodnota `"20261207-equipment-inventory-v2"`)

**Interfaces:**
- Produces: tabulky a Prisma modely níže; `TRANSFER_SOURCE_INVENTORY = "inventory"`.

Nové tabulky:
- `equipment_inventory_campaigns`: `id` INT PK AI · `name` VARCHAR(200) NOT NULL · `as_of_date` DATE NOT NULL · `status` VARCHAR(20) NOT NULL DEFAULT 'draft' · `manager_user_id` INT NOT NULL (FK `users`, osoba odpovědná za provedení) · `started_at` TIMESTAMP NULL · `closed_at` TIMESTAMP NULL · `notes` TEXT NULL · `created_by` INT NOT NULL (FK `users`) · `created_at`, `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP.
- `equipment_inventory_room_sessions`: `id` · `inventory_id` INT NOT NULL (FK, RESTRICT) · `room_id` INT NOT NULL (FK `equipment_rooms`, RESTRICT) · `opened_by` INT NOT NULL (FK `users`) · `opened_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP · `closed_at` TIMESTAMP NULL · index `(inventory_id, closed_at)`.

Nové sloupce `equipment_inventories`: `campaign_id` INT NULL (FK) · `assigned_user_id` INT NULL (FK `users`) · `method` VARCHAR(20) NOT NULL DEFAULT 'scan' · `submitted_at` TIMESTAMP NULL · `submitted_by` INT NULL · `approved_at` TIMESTAMP NULL · `approved_by` INT NULL · `returned_note` VARCHAR(500) NULL. Index `campaign_id`.

Nové sloupce `equipment_inventory_lines`: `expected_qty` INT NULL · `counted_qty` INT NULL · `found_room_id` INT NULL (FK `equipment_rooms`, SET NULL) · `found_method` VARCHAR(20) NULL · `explanation` VARCHAR(500) NULL · `proposed_action` VARCHAR(20) NULL (`dispose` / `move`) · `snapshot` JSON NULL.

- [ ] **Step 1:** Napsat migraci (každý `ADD COLUMN`, `CREATE TABLE IF NOT EXISTS`, FK a index podmíněně přes `INFORMATION_SCHEMA`), přidat ji do `SQL_PATHS`.
- [ ] **Step 2:** Spustit lokálně dvakrát `npm run db:equipment-migrate` → obakrát `OK`, druhý běh nic nemění.
- [ ] **Step 3:** Upravit `schema.prisma` podle tabulek (názvy FK přes `map:` shodně s migrací), `npx prisma generate`.
- [ ] **Step 4:** `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` → žádný `CREATE TABLE` ani `ADD COLUMN` pro `equipment_inventory*`.
- [ ] **Step 5:** `ITEM_HISTORY_RELATION_MODELS` beze změny (nové tabulky na `equipment_items` nevážou) — `npx vitest run lib/equipment` PASS, `tsc` 0 chyb.
- [ ] **Step 6:** Commit `feat(majetek): datový model inventury v2`.

### Task 2: Čistá pravidla inventarizace, stavů a skenu

**Files:**
- Create: `lib/equipment/inventory-campaign.ts` + `.test.ts`
- Create: `lib/equipment/inventory-workflow.ts` + `.test.ts`
- Create: `lib/equipment/inventory-field.ts` + `.test.ts`

**Interfaces:**
- Produces:
```ts
// inventory-campaign.ts
export type CampaignCategory = { id: number; name: string; isActive: boolean; labelRequired: boolean; responsibleUserId: number | null; itemCount: number };
export type PlannedInventory = { categoryId: number; assignedUserId: number; method: "scan" | "document" };
export function planCampaignInventories(cats: CampaignCategory[]): { inventories: PlannedInventory[]; blockers: { categoryId: number; name: string }[] };
export function campaignCloseBlocker(inventoryStatuses: string[]): string | null;

// inventory-workflow.ts
export type InventoryAction = "submit" | "return" | "approve";
export function inventoryTransition(status: string, action: InventoryAction, actor: { isManager: boolean; canWrite: boolean }): { ok: true; status: "in_progress" | "submitted" | "approved" } | { ok: false; error: string; httpStatus: 403 | 409 };
export function submitBlockers(lines: { line_status: string; explanation: string | null; found_method: string | null }[], method: "scan" | "document"): string[];

// inventory-field.ts
export type FieldScanDecision =
  | { kind: "no_room_open" }
  | { kind: "other_category"; categoryId: number }
  | { kind: "already"; lineId: number }
  | { kind: "found" | "found_elsewhere" | "found_no_room"; lineId: number; status: "found" | "unexpected"; requiresCount: boolean }
  | { kind: "extra"; status: "extra"; requiresCount: boolean };
export function decideFieldScan(input: {
  inventoryCategoryId: number;
  openRoomId: number | null;
  item: { id: number; category_id: number; room_id: number | null; quantity: number };
  line: { id: number; line_status: string; expected_room_id: number | null } | null;
}): FieldScanDecision;
export function validateCountedQty(raw: unknown): { ok: true; value: number } | { ok: false; error: string };
```

- [ ] **Step 1: Testy** (`*.test.ts`), klíčové aserce:
  - `planCampaignInventories`: neaktivní skupina a skupina s `itemCount 0` se vynechá; `labelRequired false` → `method "document"`; bez zodpovědného → v `blockers`, ne v `inventories`.
  - `campaignCloseBlocker(["approved","approved"])` → `null`; s `"submitted"` → text obsahující „neschválené“.
  - `inventoryTransition`: `in_progress`+`submit` s `canWrite` → `submitted`; `submitted`+`approve` bez `isManager` → 403; `approved`+cokoli → 409; `submitted`+`return` s `isManager` → `in_progress`; `in_progress`+`approve` → 409.
  - `submitBlockers`: řádek `missing` bez vysvětlení → hláška „U 1 chybějící položky chybí vysvětlení“; u `method "document"` neověřený řádek (`missing`) → hláška „Neověřeno dokladem: 1“.
  - `decideFieldScan`: `openRoomId null` → `no_room_open`; jiná skupina → `other_category`; řádek `found` → `already`; `expected_room_id === openRoomId` → `found`; jiná místnost → `found_elsewhere` + `unexpected`; `expected_room_id null` → `found_no_room` + `found`; bez řádku → `extra`; `quantity 3` → `requiresCount true`.
  - `validateCountedQty`: `0` ok, `"5"` ok (5), `-1`, `1.5`, `"x"`, `100001` → chyba.
- [ ] **Step 2:** `npx vitest run lib/equipment/inventory-campaign.test.ts lib/equipment/inventory-workflow.test.ts lib/equipment/inventory-field.test.ts` → FAIL (moduly neexistují).
- [ ] **Step 3:** Implementovat podle signatur.
- [ ] **Step 4:** Totéž → PASS.
- [ ] **Step 5:** Commit `feat(majetek): pravidla inventarizace, stavů a skenu v terénu`.

### Task 3: API inventarizace (založení, spuštění, uzavření)

**Files:**
- Create: `app/api/equipment/inventory-campaigns/route.ts` (GET seznam, POST založení `draft`)
- Create: `app/api/equipment/inventory-campaigns/[id]/route.ts` (GET detail s počty po skupinách, POST `{ action: "start" | "close" }`)
- Test: `lib/equipment/inventory-campaign-route.test.ts` (vzor mocků `lib/equipment/inventory-create-route.test.ts`)
- Modify: `app/api/equipment/inventories/[id]/route.ts` — akce `scan` a `complete` vrátí 409 „Inventura patří do inventarizace — použijte obrazovku inventury“, má-li inventura `campaign_id`.
- Modify: `app/api/equipment/data-prep/[step]/route.ts:29-31` — `inventoryInProgress()` vrátí `true` i při existenci inventarizace ve stavu `active` (Příprava dat je po celou inventarizaci zablokovaná, i když jsou inventury skupin už `submitted`).

**Interfaces:**
- Consumes: `planCampaignInventories`, `campaignCloseBlocker` (Task 2).
- Produces: `POST /api/equipment/inventory-campaigns` body `{ name: string (1–200), asOfDate: "YYYY-MM-DD", managerUserId: number, notes?: string }` → `201 { id }`. `POST …/[id]` `start` → `200 { inventories: number }` nebo `409 { error, blockers: { categoryId, name }[] }`; `close` → `200` nebo `409 { error }`. GET detail: `{ campaign, inventories: { id, categoryName, assignedUserName, method, status, summary: InventorySummary }[] }`.

Spuštění v jedné transakci: zamknout kampaň `FOR UPDATE`, ověřit `draft`, spočítat plán z aktuálních skupin, pro každou skupinu založit `equipment_inventories` (`scope_type "category"`, `scope_id`, `campaign_id`, `assigned_user_id`, `method`, `status "in_progress"`, `name` = `"<kampaň> — <skupina>"`) a řádky všech nevyřazených položek skupiny (`disposed_at IS NULL`) s `expected_room_id = room_id`, `expected_qty = quantity`, `line_status "missing"`; kampaň `active`, `started_at`. Probíhající inventura stejné skupiny mimo kampaň → 409 s `existingId`.

- [ ] **Step 1: Testy route:** bez `canManageRegister` → 403 u POST obou rout; neplatné datum → 400 `field: "asOfDate"`; `start` s blokery → 409 a `blockers`; `start` ne-`draft` → 409; `close` s neschválenou → 409; legacy `scan` na inventuře s `campaign_id` → 409; Příprava dat při `active` inventarizaci (všechny skupiny `submitted`) → 409.
- [ ] **Step 2:** Spustit → FAIL.
- [ ] **Step 3:** Implementovat routy (audit `inventory_campaign_create` / `_start` / `_close`).
- [ ] **Step 4:** PASS + ruční ověření proti lokální DB: založit a spustit kampaň v kopii DB (curl na :3100 s cookie správce) → počet řádků = počet nevyřazených položek skupin.
- [ ] **Step 5:** Commit `feat(majetek): API inventarizace`.

### Task 4: API terénu (místnosti, sken, počet, ruční nález, doklad, zápis místnosti)

**Files:**
- Create: `app/api/equipment/inventories/[id]/field/route.ts`
- Test: `lib/equipment/inventory-field-route.test.ts`

**Interfaces:**
- Consumes: `decideFieldScan`, `validateCountedQty` (Task 2); `resolveScanCode(raw, target)` z `lib/equipment/scan-resolve.ts`; `TRANSFER_SOURCE_INVENTORY` (Task 1).
- Produces: `POST /api/equipment/inventories/[id]/field` s `{ action, … }`:
  - `room_open { code }` → `{ session: { id, roomId, roomName }, expected: FieldLine[] , message?: string }` (předchozí otevřená relace téže inventury se zavře)
  - `scan { code }` → `{ decision: FieldScanDecision["kind"], line?: FieldLine, categoryName?: string, responsibleName?: string }`
  - `room_close {}` → `{ summary: { found: number; missing: FieldLine[] } }`
  - `count { lineId, countedQty }` · `manual_found { lineId }` · `document_verify { lineIds: number[], note: string }` · `assign_room { lineId }` → `{ line: FieldLine }`
  - `type FieldLine = { id: number; itemId: number; name: string; assetTag: string | null; photoUrl: string | null; status: string; expectedRoomName: string | null; foundRoomName: string | null; expectedQty: number | null; countedQty: number | null }`

Pravidla: každá akce zamkne řádek inventury `FOR UPDATE` a ověří `status === "in_progress"` (jinak 409 „Inventura je odevzdaná“ / „schválená“), oprávnění `canWriteEquipment(userId, inventory.scope_id)`. `room_open` přijme jen kód místnosti (`resolveScanCode(code, "room")`), `scan` jen položku (`"item"`). Sken `extra` založí řádek se `found_room_id`. `assign_room` jen pro řádek, jehož položka má `room_id NULL` a řádek má `found_room_id`: zapíše `room_id` + `equipment_location_history` (`source "inventory"`, `from_room_id NULL`) bez protokolu a notifikací. `document_verify` jen u `method "document"`, poznámka 1–255 znaků do `notes`, `found_method "document"`. Audit u každé akce (`inventory_room_open`, `inventory_scan`, …) s předchozím a novým stavem řádku.

- [ ] **Step 1: Testy route:** cizí skupina → 403; sken bez otevřené místnosti → 400 „Nejdřív naskenujte QR místnosti“; sken po `submitted` → 409; dvojitý sken téhož → druhý `already` a jediný zápis; místnost bez očekávaných položek → 200 s `message` „Z vaší skupiny tu nic být nemá“; `assign_room` u položky s místností → 409; `count` s `-1` → 400; `document_verify` u `method "scan"` → 400.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementovat.
- [ ] **Step 4:** PASS + `npx vitest run lib/equipment` + `tsc`.
- [ ] **Step 5:** Commit `feat(majetek): API inventury v terénu`.

### Task 5: Rozdíly, odevzdání, vrácení, schválení se snímkem

**Files:**
- Create: `lib/equipment/inventory-snapshot.ts` + `.test.ts`
- Create: `app/api/equipment/inventories/[id]/review/route.ts`
- Test: `lib/equipment/inventory-review-route.test.ts`

**Interfaces:**
- Consumes: `inventoryTransition`, `submitBlockers` (Task 2).
- Produces:
```ts
export type InventoryLineSnapshot = {
  assetTag: string | null; name: string; serialNumber: string | null; categoryName: string;
  expectedRoom: string | null; foundRoom: string | null; expectedQty: number; countedQty: number | null;
  unitPrice: string | null; // Decimal jako text, bez DPH
  status: "found" | "unexpected" | "extra" | "missing"; foundMethod: "scan" | "manual" | "document" | null;
  foundBy: string | null; foundAt: string | null; explanation: string | null; proposedAction: "dispose" | "move" | null;
};
export function buildLineSnapshot(src: {
  line: { line_status: string; expected_qty: number | null; counted_qty: number | null; found_method: string | null;
    scanned_at: Date | null; explanation: string | null; proposed_action: string | null };
  item: { name: string; asset_tag: string | null; serial_number: string | null; purchase_price: { toFixed(n: number): string } | null; quantity: number };
  expectedRoomName: string | null; foundRoomName: string | null; foundByName: string | null; categoryName: string;
}): InventoryLineSnapshot; // expectedQty = line.expected_qty ?? item.quantity
```
  `POST …/review` s `{ action: "explain", lineId, explanation, proposedAction? }` · `{ action: "submit" }` · `{ action: "return", note }` · `{ action: "approve" }`.

Pravidla: `explain` jen ve stavu `in_progress` (1–500 znaků). `submit` → `submitBlockers` prázdné, jinak 400 se seznamem; zapíše `submitted_at/by`; notifikace v `notifications` pro `campaign.manager_user_id` (`type "equipment_inventory"`, odkaz `/equipment/inventarizace/<campaignId>`). `return` (správa) → `in_progress`, `returned_note`, notifikace `assigned_user_id`. `approve` (správa) v jedné transakci: zamknout inventuru, pro každý řádek `snapshot = buildLineSnapshot(...)`, `approved_at/by`. Po `approved` se `snapshot` už nikdy nepřepisuje.

- [ ] **Step 1: Testy:** `buildLineSnapshot` — cena `Decimal("1250.50")` → `"1250.50"`, `null` → `null`; `countedQty` u kusové položky `null`. Route: `submit` s chybějícím vysvětlením → 400; `approve` zodpovědným bez správy → 403; `approve` dvakrát → druhé 409; po `approve` změna `purchase_price` položky nezmění `snapshot` (test čte snímek z volání `update`).
- [ ] **Step 2:** FAIL. **Step 3:** Implementovat. **Step 4:** PASS + `tsc`.
- [ ] **Step 5:** Commit `feat(majetek): odevzdání a schválení inventury se snímkem`.

### Task 6: Terénní obrazovka inventury skupiny

**Files:**
- Create: `app/(dashboard)/equipment/_components/QrCameraReader.tsx` (vyjmout z `scan/page.tsx`: start/stop `Html5Qrcode`, `createScanGate`, prop `onCode(code: string)`, `paused: boolean`)
- Modify: `app/(dashboard)/equipment/scan/page.tsx` (použít `QrCameraReader`, chování beze změny)
- Create: `app/(dashboard)/equipment/inventura/[id]/page.tsx` (server: oprávnění `canWriteEquipment(userId, scope_id)` nebo `canManageRegister`, jinak redirect) + `InventoryFieldClient.tsx`
- Modify: `app/(dashboard)/equipment/inventura/InventuraClient.tsx` — sekce „Moje inventury“ (inventury s `campaign_id`, kde smí zapisovat) s odkazem na `/equipment/inventura/<id>`; starý průběh zůstává pro inventury bez kampaně.

**Interfaces:**
- Consumes: API Task 4 a 5 (`field`, `review` `explain`/`submit`).

Obrazovka (mobil): hlavička s názvem a počitadlem „Nalezeno X / Y“, tlačítko **Skenovat**; seznam místností s počtem zbývajících + „Bez místnosti“; po skenu místnosti seznam očekávaných s fotkou; výsledek skenu nad kamerou (ikona + text + vibrace); dialog počtu pro `requiresCount`; „Najít ručně“ s hledáním v seznamu; u `found_no_room` tlačítko „Zapsat místnost“; „Hotovo v místnosti“ = souhrn s fotkami chybějících; záložka **Rozdíly** s vysvětlením a příznakem (u „Nalezeno jinde“ navíc tlačítko **Přesunout** — stávající `EquipmentTransferModal` do zjištěné místnosti, s protokolem; řádek inventury se tím nemění); **Odevzdat** v `EquipmentDialog` se souhrnem. U `method "document"` místo kamery seznam se zaškrtnutím a polem „Doklad“. Po vrácení banner s `returned_note`.

- [ ] **Step 1:** Vyjmout `QrCameraReader`, scan page beze změny chování — Playwright 390×844: `/equipment/scan` ruční zadání kódu dál funguje.
- [ ] **Step 2:** Postavit `InventoryFieldClient` nad API.
- [ ] **Step 3:** Playwright 390×844 na kopii DB: spuštěná kampaň → otevřít místnost ručním kódem → sken položky (nalezeno), položky jiné místnosti (nalezeno jinde), jiné skupiny (hláška), počítané (dialog) → Hotovo v místnosti → vysvětlit chybějící → Odevzdat. Snímky obrazovky do scratchpadu.
- [ ] **Step 4:** `tsc` + `npx vitest run lib/equipment`.
- [ ] **Step 5:** Commity zvlášť: `refactor(majetek): sdílená kamera skeneru`, `feat(majetek): terénní obrazovka inventury skupiny`.

### Task 7: Obrazovky správce inventarizace

**Files:**
- Create: `app/(dashboard)/equipment/inventarizace/page.tsx` (seznam + založení) a `[id]/page.tsx` + `CampaignClient.tsx` (průběh po skupinách, Spustit s výpisem blokerů, u odevzdané Schválit / Vrátit s poznámkou, Uzavřít, odkazy na soupis)
- Modify: `app/(dashboard)/equipment/_components/EquipmentModuleNav.tsx` — položka „Inventarizace“ jen pro `canManageRegister`

**Interfaces:**
- Consumes: API Task 3 a 5; odkazy na reporty z Task 8 (`/api/equipment/inventories/<id>/report?kind=…&format=…`).

- [ ] **Step 1:** Postavit obrazovky (desktop i mobil), potvrzení v `EquipmentDialog`.
- [ ] **Step 2:** Playwright desktop: založit → Spustit (s blokerem → vidět výpis skupin) → po odevzdání z Task 6 Vrátit → znovu odevzdat → Schválit → Uzavřít; ověřit, že po schválení terénní obrazovka nedovolí sken.
- [ ] **Step 3:** `tsc` + testy. **Step 4:** Commit `feat(majetek): obrazovky inventarizace pro správu evidence`.

### Task 8: Inventurní soupis a protokol rozdílů (PDF + XLSX)

**Files:**
- Create: `lib/equipment/inventory-report/model.ts` + `.test.ts`
- Create: `lib/equipment/inventory-report/pdf.ts`, `xlsx.ts`
- Create: `app/api/equipment/inventories/[id]/report/route.ts`, `app/api/equipment/inventory-campaigns/[id]/report/route.ts`

**Interfaces:**
- Consumes: `InventoryLineSnapshot`, `buildLineSnapshot` (Task 5).
- Produces:
```ts
export type InventoryReportKind = "soupis" | "rozdily";
export type InventoryReportModel = {
  kind: InventoryReportKind; preview: boolean;
  header: { entity: "Integraf, s.r.o."; campaignName: string; asOfDate: string; categoryName: string | null;
    startedAt: string; endedAt: string | null; method: string; responsibleName: string; managerName: string };
  rows: InventoryLineSnapshot[];
  totals: { count: number; valueTotal: string; withoutPrice: number; differenceValue: string };
};
export function buildInventoryReport(input: { kind: InventoryReportKind; preview: boolean; header: InventoryReportModel["header"]; rows: InventoryLineSnapshot[] }): InventoryReportModel;
export async function renderInventoryReportPdf(m: InventoryReportModel): Promise<Uint8Array>;
export function renderInventoryReportXlsx(m: InventoryReportModel): Buffer;
```
`GET …/report?kind=soupis|rozdily&format=pdf|xlsx`: oprávnění čtení skupiny (`canReadEquipment(userId, scope_id)`); po `approved` řádky jen ze `snapshot`, jinak `preview: true` a snímek se počítá za běhu. Ocenění řádku = `unitPrice × (countedQty ?? expectedQty)` u nalezených, rozdíl = `unitPrice × (zjištěno − evidováno)`, chybějící zjištěno = 0. Způsob: `scan` → „Fyzicky — skenem štítků“, `document` → „Dokladová inventura“. Zahájení = `created_at` inventury, ukončení = `submitted_at`. PDF A4 na šířku přes `setupPdfWithFonts`, podpisové bloky „Osoba odpovědná za zjištění skutečného stavu“ a „Osoba odpovědná za provedení inventarizace“ (jméno, datum, podpis), číslo strany „Strana X z Y“, vodoznak `NÁHLED — neschváleno` při `preview`. Souhrnný report kampaně = sloučené řádky všech skupin se skupinou ve sloupci. Název souboru `Inventurni-soupis-<kampaň>-<skupina>.pdf` (bez diakritiky).

- [ ] **Step 1: Testy modelu:** součty (2 ks × `1000.00` + chybějící `500.00` → `valueTotal "2000.00"`, `differenceValue "-500.00"`); `withoutPrice` počítá `unitPrice null`; `kind "rozdily"` obsahuje jen `missing`/`unexpected`/`extra` a řádky s `countedQty ≠ expectedQty`; počet `0` u počítané = chybí.
- [ ] **Step 2:** FAIL. **Step 3:** Implementovat model, PDF, XLSX, routy. **Step 4:** PASS + `tsc`.
- [ ] **Step 5:** Vizuální kontrola: vygenerovat PDF z kopie DB (dlouhý název, 200 řádků, diakritika) → stránkování, podpisy na poslední straně, vodoznak; XLSX otevřít a zkontrolovat čísla jako čísla.
- [ ] **Step 6:** Commit `feat(majetek): inventurní soupis a protokol rozdílů`.

### Task 9: Import cen z ABRA Gen

**Předpoklad:** vzorový export evidence drobného majetku z ABRA Gen od Vojty (jen do scratchpadu, nikdy do repa). Před Step 1 podle něj potvrdit názvy sloupců.

**Files:**
- Create: `lib/equipment/price-import.ts` + `.test.ts`
- Create: `app/api/equipment/price-import/route.ts` (POST multipart `mode=preview|apply`, jen `canAdministerEquipment`)
- Create: `app/(dashboard)/equipment/settings/ceny/page.tsx` + `PriceImportClient.tsx`; odkaz v nastavení modulu

**Interfaces:**
```ts
export type PriceRow = { assetTag: string; price: string; purchaseDate: string | null; rowNumber: number };
export function parseGenPriceSheet(buf: Buffer): { rows: PriceRow[]; errors: { rowNumber: number; error: string }[] };
export type PricePlanRow = { itemId: number; assetTag: string; oldPrice: string | null; newPrice: string; oldDate: string | null; newDate: string | null; conflict: boolean; overThreshold: boolean };
export function planPriceImport(rows: PriceRow[], items: { id: number; asset_tag: string | null; purchase_price: string | null; purchase_date: string | null }[]): { matched: PricePlanRow[]; unmatched: string[]; duplicates: string[] };
```
Hlavičky (bez ohledu na velikost písmen a diakritiku): inventární číslo `Inventární číslo` | `Inv. číslo` | `Číslo`; cena `Pořizovací cena` | `Cena`; datum `Datum pořízení` | `Datum zařazení` — upřesnit podle exportu. `conflict` = položka už má jinou cenu; `overThreshold` = cena > 80 000 (odepisovaný majetek → upozornění). `apply` přijme jen vybraná `itemId` z aktuálního plánu, cenu s `conflict` přepíše jen s `overwrite: true`, v jedné transakci se souhrnným auditem (`item_price_import`, staré a nové hodnoty). Během probíhající inventarizace povoleno (ceny jdou do snímku až při schválení).

- [ ] **Step 1: Testy:** párování podle `asset_tag` bez ohledu na mezery; duplicitní číslo v exportu → `duplicates`; cena `"1 250,50"` → `"1250.50"`; neplatná cena → `errors`; `conflict` a `overThreshold` správně.
- [ ] **Step 2:** FAIL. **Step 3:** Implementovat. **Step 4:** PASS + `tsc`.
- [ ] **Step 5:** Ověřit na kopii DB s Vojtovým exportem: náhled → provedení vybraných → ceny v položkách, audit.
- [ ] **Step 6:** Commit `feat(majetek): import cen drobného majetku z ABRA Gen`.

### Task 10: Pravidla modulu, nápověda a celková kontrola

**Files:**
- Modify: `lib/equipment/CLAUDE.md` (sekce Inventura: inventarizace, stavy, snímek, výjimka `source "inventory"`, nová migrace v seznamu)
- Modify: `docs/MODUL_MAJETEK_*.md` — postup inventarizace pro zodpovědné (krátce)

- [ ] **Step 1:** Doplnit dokumentaci.
- [ ] **Step 2:** Celý průchod na kopii DB ve worktree :3100 (Playwright): kampaň se 2 skupinami (sken i doklad) → odevzdat → vrátit → schválit → soupisy PDF/XLSX za skupinu i kampaň → uzavřít.
- [ ] **Step 3:** `npx vitest run` (celé repo), `tsc`, `npm run build` ve worktree.
- [ ] **Step 4:** Commit `docs(majetek): pravidla a postup inventury v2`.
