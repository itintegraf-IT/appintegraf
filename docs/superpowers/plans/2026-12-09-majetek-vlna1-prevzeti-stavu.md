# Majetek vlna 1 — převzetí stavu majetku: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplikace převezme stav majetku k 30. 9. 2026 (ceny, data zařazení, střediska, vyřazení, výsledky inventury 10/2026, chybějící položky) importem normalizovaného balíčku s náhledem proti živé DB.

**Architecture:** Nová pole `equipment_items` (idempotentní migrace). Čisté moduly `lib/equipment/baseline-import/` (parser sešitu, plánovač proti snímku DB, kontrolní součty) + zápis po dávkách v transakcích + REST route (náhled / provedení) + stránka Nastavení → Převzetí stavu podle vzoru Ceny z ABRA Gen. Balíček sestaví lokální skript **mimo repozitář** u zdrojových dat.

**Tech Stack:** Next.js 15 App Router (REST routes), Prisma 7 + MariaDB 10.11 (server) / MySQL 8 (lokálně AMPPS), Vitest, SheetJS (`xlsx`), Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-09-majetek-vlna1-prevzeti-stavu-design.md`

## Global Constraints

- Pravidla modulu `lib/equipment/CLAUDE.md` platí celá (auth trojice, `canAdministerEquipment`, české chyby bez `e.message`, audit u každé mutace, vícekrokové zápisy v `prisma.$transaction`, žádné Server Actions, žádné tvrdé mazání).
- **Repo je veřejné:** žádná skutečná data (jména, ceny, inventární čísla z evidence, názvy souborů se zdrojovými daty) v kódu, testech, commitech ani dokumentaci. Testy používají vymyšlené hodnoty.
- **Doplňuje se jen prázdné:** existující neprázdná hodnota se nikdy nepřepíše; rozpor = konflikt.
- Migrace jen přidávají, idempotentní přes `INFORMATION_SCHEMA` + `PREPARE` (vzor `20261003120000_equipment_label_printing`), přidat na konec `SQL_PATHS` v `scripts/run-equipment-migrations.mjs`; žádné `ADD COLUMN IF NOT EXISTS`, žádné `migrate dev`.
- Místnost položky s místností se mění jen přesunem (`room-transfer.ts`, s protokolem); první umístění jen se `source: "import"` (bez protokolu).
- Číselná řada: přidělení jen `allocateAssetTags(tx, n)`, `lockAssetTagSeries(tx)` jako první příkaz transakce; ruční číslo od startu výš se odmítá (`manualTagSeriesConflict`).
- Texty UI česky; interní kódy akcí/stavů se uživateli nezobrazují syrově. Nový kód UI používá tokeny (`bg-card`, `text-muted-foreground`, `border-border`, `bg-primary`), ne `gray-*`/`red-*`.
- Ceny jako řetězec `"12345.67"` (2 desetinná místa) mezi parserem, plánem a zápisem; DB `Decimal(10,2)`.
- Datum v historii a vyřazení = sloupec `Datum` balíčku (30. 9. 2026), ne čas importu.
- Převodník středisek: `80→1040, 90→1050, 100→1012, 110→1030, 120→1011, 130→1010, 140→1010`; `0` a neznámé → `null`.
- Ocenění více kusů: cena za kus podle účetní karty; oprava kusů cenu nemění, rozdíl = „rozdíl z inventury“.

## Review Focus

1. **Opakované nahrání téhož balíčku** (i po přerušení v půlce) nic nezdvojí: hotové řádky jsou „beze změny“, založené položky se poznají podle značky `[import:<Zdroj>]` — test v Task 3 a Task 5.
2. **Položka změněná mezi náhledem a provedením** (někdo zadal místnost/cenu, vyřadil ji) se nepřepíše ani neprovede, vrátí se jako přeskočená — test v Task 5.
3. **Buňky v různých formátech:** inventární číslo jako číslo i text s mezerami, cena s čárkou/mezerou/jako číslo, datum jako sériové číslo Excelu i `d. m. yyyy` — test v Task 3.
4. **Vyřazení položky, která je přiřazená, v servisu nebo už vyřazená** → konflikt / beze změny, nikdy tichá změna — test v Task 3.
5. **Založení bez nastavené číselné řady / s číslem v řadě od startu výš / s neexistující skupinou** → konflikt s českým důvodem, nic nezaloženo — test v Task 3 a Task 5.

---

### Task 1: Nová pole položky, migrace a číselník středisek

**Files:**
- Create: `prisma/migrations/20261209120000_equipment_baseline_fields/migration.sql`
- Modify: `scripts/run-equipment-migrations.mjs` (`SQL_PATHS` — přidat na konec)
- Modify: `prisma/schema.prisma` (model `equipment_items`)
- Create: `lib/equipment/cost-centers.ts`
- Test: `lib/equipment/cost-centers.test.ts`

**Interfaces:**
- Produces: sloupce `equipment_items`: `in_service_date DATE NULL`, `cost_center VARCHAR(10) NULL`, `gl_account VARCHAR(10) NULL`, `disposal_document VARCHAR(255) NULL`, `origin_note TEXT NULL` (Prisma: `in_service_date DateTime? @db.Date`, `cost_center String? @db.VarChar(10)`, `gl_account String? @db.VarChar(10)`, `disposal_document String? @db.VarChar(255)`, `origin_note String? @db.Text`).
- Produces: `COST_CENTERS: readonly { code: string; name: string }[]`, `isCostCenterCode(code: string): boolean`, `costCenterName(code: string | null): string | null`, `convertLegacyCostCenter(old: string | number | null): string | null`, `SMALL_ASSET_GL_ACCOUNT = "501700"`.

- [ ] **Step 1: Failing test `cost-centers.test.ts`**

```ts
expect(convertLegacyCostCenter("140")).toBe("1010");
expect(convertLegacyCostCenter(130)).toBe("1010");
expect(convertLegacyCostCenter(" 90 ")).toBe("1050");
expect(convertLegacyCostCenter("80")).toBe("1040");
expect(convertLegacyCostCenter("100")).toBe("1012");
expect(convertLegacyCostCenter("110")).toBe("1030");
expect(convertLegacyCostCenter("120")).toBe("1011");
expect(convertLegacyCostCenter("1050")).toBe("1050"); // už nový kód
expect(convertLegacyCostCenter("0")).toBeNull();
expect(convertLegacyCostCenter("999")).toBeNull();
expect(convertLegacyCostCenter(null)).toBeNull();
expect(isCostCenterCode("1010")).toBe(true);
expect(isCostCenterCode("140")).toBe(false);
expect(costCenterName("1051")).toBe("IT");
```

- [ ] **Step 2:** `npx vitest run lib/equipment/cost-centers.test.ts` → FAIL (modul neexistuje).
- [ ] **Step 3: Implement `cost-centers.ts`.** `COST_CENTERS` = `1010 Výroba`, `1011 Údržba a správa`, `1012 Expedice`, `1030 Obchod`, `1040 Majitelé`, `1050 Administrativa`, `1051 IT`, `1052 Finance & Právo`, `1101 Pre Press + DTP`, `1103 Rotační tisk`, `1104 Ofsetový tisk`. Převodník podle Global Constraints; vstup už platný nový kód vrací beze změny.
- [ ] **Step 4:** test → PASS.
- [ ] **Step 5: Migrace** — pět bloků `SET @… := (SELECT IF(COUNT(*)=0,'ALTER TABLE equipment_items ADD COLUMN …','SELECT 1') FROM INFORMATION_SCHEMA.COLUMNS WHERE …); PREPARE/EXECUTE/DEALLOCATE` podle vzoru; komentář v hlavičce „Majetek, vlna 1 (převzetí stavu): …“. Přidat cestu na konec `SQL_PATHS`. Upravit `schema.prisma`.
- [ ] **Step 6: Ověření lokálně** — `npm run db:equipment-migrate` (2× — druhé spuštění projde bez chyby), `npx prisma generate`, `npx tsc --noEmit` bez nových chyb. Dev server neběží; nespouštět ho na :3000.
- [ ] **Step 7: Commit** `feat(majetek): pole zařazení, středisko, účet a původ položky`.

### Task 2: Nová pole v detailu a úpravě položky, text číselné řady

**Files:**
- Modify: `app/(dashboard)/equipment/[id]/page.tsx` (sekce pořízení: Datum zařazení, Středisko „1010 – Výroba“, Účet, u vyřazené Doklad k vyřazení; Původ záznamu jako sbalitelný text, jen pro `canManageRegister`)
- Modify: `app/(dashboard)/equipment/[id]/edit/page.tsx` + `app/api/equipment/[id]/route.ts` (PUT: `in_service_date`, `cost_center`, `gl_account` — jen `canManageRegister`; `origin_note` se formulářem **nemění**)
- Create: `lib/equipment/item-accounting-validation.ts`
- Test: `lib/equipment/item-accounting-validation.test.ts`
- Modify: `app/(dashboard)/equipment/settings/numbering/NumberingSettingsClient.tsx`, `lib/equipment/asset-number.ts` (komentář), `docs/MODUL_MAJETEK_QR.md:234` — „poslední číslo v ABRA Gen“ → „nejvyšší použité inventární číslo drobného majetku (i z dřívější evidence)“.

**Interfaces:**
- Consumes: `isCostCenterCode`, `SMALL_ASSET_GL_ACCOUNT` (Task 1).
- Produces: `validateItemAccounting(input: { in_service_date?: unknown; cost_center?: unknown; gl_account?: unknown }): { ok: true; value: { in_service_date: Date | null; cost_center: string | null; gl_account: string | null } } | { ok: false; field: "in_service_date" | "cost_center" | "gl_account"; error: string }`.

- [ ] **Step 1: Failing test** — `validateItemAccounting({ cost_center: "140" })` → `{ ok: false, field: "cost_center", error: "Neznámé středisko" }`; `{ cost_center: "1010", gl_account: "501700", in_service_date: "2026-11-12" }` → ok s `Date` UTC půlnoc; `{ gl_account: "50170A" }` → `field: "gl_account"`, `error: "Účet musí být číslo (3–6 číslic)"`; `{ in_service_date: "2026-02-30" }` → `field: "in_service_date"`, `error: "Neplatné datum zařazení"`; prázdné řetězce → `null`.
- [ ] **Step 2:** test FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [ ] **Step 5:** zapojit do PUT (400 s `field` při chybě; uživatel bez `canManageRegister` tato pole nezmění — server je ignoruje, ne 403) a do formuláře/detailu. Audit PUT už zapisuje staré/nové hodnoty — nová pole do něj zahrnout.
- [ ] **Step 6:** `npx vitest run lib/equipment` PASS, `npx tsc --noEmit` čisté.
- [ ] **Step 7: Commit** `feat(majetek): zařazení, středisko a účet v kartě položky`.

### Task 3: Parser a plánovač balíčku (čisté funkce)

**Files:**
- Create: `lib/equipment/baseline-import/types.ts`, `parse.ts`, `plan.ts`, `totals.ts`
- Test: `lib/equipment/baseline-import/parse.test.ts`, `plan.test.ts`, `totals.test.ts`

**Interfaces:**
- Consumes: `normalizeHeader` (`lib/equipment/excel-import.ts`), `parsePriceCell`, `parsePurchaseDateCell`, `normalizeAssetTagKey` (`lib/equipment/price-import.ts` — použít, ne kopírovat; `usedRange` z price-import exportovat a sdílet), `isCostCenterCode`, `SMALL_ASSET_GL_ACCOUNT`, `manualTagSeriesConflict`, `AssetTagSeries` (`asset-number.ts`), `EQUIPMENT_ITEM_STATUS`, `normalizeCategoryName`.
- Produces (`types.ts`):

```ts
export const BASELINE_ACTIONS = ["doplnit","umistit","presunout","kusy","vyradit","zalozit","rozhodnout"] as const;
export type BaselineAction = (typeof BASELINE_ACTIONS)[number];
export type BaselineRow = {
  rowNumber: number; action: BaselineAction; source: string;          // Zdroj (povinný, unikátní v souboru)
  assetTag: string | null; name: string | null; category: string | null;
  quantity: number | null; oldQuantity: number | null;
  unitPrice: string | null; purchaseDate: string | null; inServiceDate: string | null;
  costCenter: string | null; glAccount: string | null; roomCode: string | null;
  document: string | null; supplier: string | null; reason: string | null; date: string | null; note: string | null;
};
export type BaselineRowState = "apply" | "unchanged" | "conflict" | "decide";
export type BaselinePlanRow = BaselineRow & {
  state: BaselineRowState; itemId: number | null;
  changes: Record<string, { from: string | number | null; to: string | number | null }>;
  conflicts: string[];               // české důvody
  roomId: number | null; moveKind: "place" | "move" | null; categoryId: number | null;
};
export type BaselineDbItem = { id: number; asset_tag: string | null; name: string; status: string | null; room_id: number | null;
  quantity: number; purchase_price: string | null; purchase_date: string | null; in_service_date: string | null;
  cost_center: string | null; gl_account: string | null; invoice_number: string | null; supplier: string | null;
  origin_note: string | null; disposed_at: string | null; hasOpenAssignment: boolean };
export type BaselineDbContext = { items: BaselineDbItem[]; rooms: { id: number; code: string; name: string; is_active: boolean }[];
  categories: { id: number; name: string }[]; series: AssetTagSeries | null };
export type BaselineTotals = { referenceCount: number; referenceValue: string; afterCount: number; afterValue: string;
  inventoryDifference: string; unpricedNew: number; outsidePackageCount: number; outsidePackageValue: string };
export type BaselinePlan = { rows: BaselinePlanRow[]; counts: Record<BaselineAction, Record<BaselineRowState, number>>; totals: BaselineTotals };
export type BaselineSheetResult = { rows: BaselineRow[]; errors: { rowNumber: number; error: string }[] };
```

- `parseBaselineSheet(buf: Buffer | Uint8Array): BaselineSheetResult` — list `Převzetí` (jinak první list), hlavička v prvních 10 řádcích, sloupce (porovnání přes `normalizeHeader`): `Akce, Zdroj, Inv. číslo, Název, Skupina, Ks, Původní ks, Pořizovací cena, Datum pořízení, Datum zařazení, Středisko, Účet, Kód místnosti, Doklad, Dodavatel, Důvod, Datum, Poznámka`. Max 20 000 řádků (`BASELINE_MAX_ROWS`). Chyby řádku: neznámá akce, chybějící/duplicitní `Zdroj`, chybějící `Inv. číslo` u akcí kromě `zalozit`/`rozhodnout`, neplatná cena/datum/Ks, středisko mimo číselník → řádek do `errors`, ne do `rows`.
- `planBaselineImport(rows: BaselineRow[], ctx: BaselineDbContext): BaselinePlan` — pravidla:
  - položka podle `normalizeAssetTagKey(assetTag)`; značka `[import:<source>]` = první řádek `origin_note`.
  - `doplnit`: pole `purchase_price←unitPrice`, `purchase_date`, `in_service_date`, `cost_center`, `gl_account`, `origin_note←note` (s prefixem značky jen u `zalozit`; u `doplnit` bez značky). Prázdné v DB → změna; stejné → nic; jiné → konflikt „<pole>: v aplikaci X, v balíčku Y“. Stav: změny → `apply` (konflikty se jen vypíší), bez změn a s konflikty → `conflict`, jinak `unchanged`. Vyřazená položka → `conflict` „Položka je vyřazená“.
  - `umistit`/`presunout`: `roomCode` → aktivní místnost (jinak `conflict` „Místnost s kódem X v aplikaci není“). Položka bez místnosti → `apply`, `moveKind: "place"`; stejná místnost → `unchanged`; jiná místnost → `presunout` `apply` `moveKind: "move"`, `umistit` `conflict` „Položka už je v místnosti <kód – název>“. Vyřazená → `conflict`.
  - `kusy`: `quantity` v DB = `quantity` balíčku → `unchanged`; = `oldQuantity` → `apply`; jinak `conflict`.
  - `vyradit`: už vyřazená → `unchanged`; `hasOpenAssignment` nebo stav `přiřazeno`/`servis` → `conflict` („Položka je přiřazená držiteli“ / „Položka je v servisu“); `quantity` ≠ `Ks` balíčku (je-li vyplněn) → `conflict`; jinak `apply` (`status`, `disposed_at←date`, `disposal_reason←reason`, `disposal_document←document`).
  - `zalozit`: položka se značkou `[import:<source>]` existuje → `unchanged`; s `assetTag`: číslo existuje → `conflict` „Inventární číslo už existuje“; `manualTagSeriesConflict` → `conflict`; bez `assetTag` a `series === null` → `conflict` „Číselná řada inventárních čísel není nastavená“; `category` (přes `normalizeCategoryName`) neexistuje → `conflict` „Skupina X v aplikaci není“; `roomCode` vyplněný a neexistuje → `conflict`; jinak `apply`.
  - `rozhodnout` → `decide`.
- `computeBaselineTotals(rows: BaselineRow[], plan: BaselinePlanRow[], ctx: BaselineDbContext): BaselineTotals` — hodnota = cena × ks (2 desetinná místa, počítat v haléřích jako `bigint`/celá čísla, ne float). Reference: řádky `doplnit` a `zalozit` s `glAccount === "501700"` a cenou (ks = `Ks`). Po provedení: simulace plánu nad `ctx.items` (jen `apply` řádky) — aktivní položky s `gl_account = 501700` po simulaci. `inventoryDifference` = Σ (`quantity − oldQuantity`) × cena u `kusy` v `apply`. `unpricedNew` = `zalozit` bez ceny. `outsidePackage*` = aktivní položky s účtem 501700 po simulaci, které balíček nezmiňuje.

- [ ] **Step 1: Failing testy** (vymyšlená data, např. tag `"900001"`, místnost `"9001"`):
  - `parse.test.ts`: sešit sestavený v testu přes `XLSX.utils.aoa_to_sheet` — inv. číslo `900001` (číslo) i `" 900002 "` → `"900001"`/`"900002"`; cena `"1 234,50"` i `1234.5` → `"1234.50"`; datum `45930` (sériové) i `"30. 9. 2025"` → ISO; neznámá akce `"smazat"` → error `"Neznámá akce „smazat“"`; duplicitní `Zdroj` → error na druhém řádku; středisko `"140"` → error `"Neznámé středisko 140"`.
  - `plan.test.ts`: jeden test na každé pravidlo výše (vč. Review Focus 1, 4, 5): `doplnit` doplní prázdné a u neprázdné jiné ceny vrátí `conflicts[0]` obsahující `"Pořizovací cena"`; `zalozit` podruhé (položka se značkou existuje) → `unchanged`; `vyradit` přiřazené → `conflict`; `zalozit` bez řady → konflikt `"Číselná řada inventárních čísel není nastavená"`; `presunout` do stejné místnosti → `unchanged`; `umistit` položky s jinou místností → `conflict`.
  - `totals.test.ts`: 2 položky 501700 (100,00 × 1; 50,00 × 4) + `kusy` 4→6 → `referenceValue "300.00"`, `inventoryDifference "100.00"`, `afterValue "400.00"`.
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** `npx vitest run lib/equipment/baseline-import` PASS.
- [ ] **Step 5: Commit** `feat(majetek): parser a plán převzetí stavu`.

### Task 4: Přesun v transakci s datem

**Files:**
- Modify: `lib/equipment/room-transfer.ts`
- Test: `lib/equipment/room-transfer.test.ts` (nový nebo doplnit existující; mock `tx` jako v `data-prep-route.test.ts`)

**Interfaces:**
- Produces: `transferInTx(tx: PrismaTransactionClient, params: { equipmentId: number; toRoomId: number; userId: number; source: TransferSource; notes?: string | null; transferredAt?: Date }): Promise<TransferResult>` — stejné kontroly a zápisy jako dnes (update položky, historie, protokol `PM-<rok data přesunu>-<id>`), `transferred_at = transferredAt ?? now`, **audit v téže transakci** (`logEquipmentAudit(..., tx)`), bez notifikací. `transferEquipmentToRoom` volá `prisma.$transaction(tx => transferInTx(tx, …))` a notifikace nechává jako dnes — chování pro stávající volající se nemění.

- [ ] **Step 1: Failing test:** `transferInTx` s `transferredAt = new Date("2026-09-30T00:00:00Z")` zapíše historii s tímto `transferred_at` a protokol `PM-2026-<id>`; vyřazená položka → throw `"Vyřazený majetek nelze přesouvat"`; stejná místnost → throw `"Položka už je v této místnosti"`.
- [ ] **Step 2:** FAIL → **Step 3:** refaktor → **Step 4:** PASS + celé `npx vitest run lib/equipment` PASS.
- [ ] **Step 5: Commit** `refactor(majetek): přesun do místnosti i uvnitř transakce a se zadaným datem`.

### Task 5: Provedení plánu (zápis po dávkách)

**Files:**
- Create: `lib/equipment/baseline-import/load.ts`, `apply.ts`
- Test: `lib/equipment/baseline-import/apply.test.ts`
- Modify: `lib/equipment/item-history.ts` jen pokud test `ITEM_HISTORY_RELATION_MODELS` vyžaduje (nová tabulka nevzniká — nemělo by).

**Interfaces:**
- Consumes: Task 3 typy a `planBaselineImport`; `transferInTx` (Task 4); `TRANSFER_SOURCE_IMPORT`; `lockAssetTagSeries`, `allocateAssetTags`; `logEquipmentAudit`.
- Produces:
  - `loadBaselineContext(db: PrismaTransactionClient, assetTags?: string[]): Promise<BaselineDbContext>` — položky (všechny s `asset_tag` nebo se značkou `[import:` v `origin_note`), otevřená přiřazení (`equipment_assignments.returned_at IS NULL`), místnosti, skupiny, řada (`readAssetTagSeries`; uvnitř zápisové transakce místo toho `lockAssetTagSeries`).
  - `BASELINE_BATCH_SIZE = 200`
  - `applyBaselineBatch(tx: PrismaTransactionClient, rows: BaselineRow[], userId: number, fileName: string): Promise<{ applied: BaselinePlanRow[]; skipped: { rowNumber: number; reason: string }[] }>` — **první příkaz** `lockAssetTagSeries(tx)` (když dávka obsahuje `zalozit`), pak `loadBaselineContext` a `planBaselineImport` nad stavem v transakci; provádí jen řádky ve stavu `apply` (ostatní → `skipped` s českým důvodem). Zápisy **podmíněné** (`updateMany` s `where` na očekávané staré hodnoty, `count !== 1` → skipped „Položka se mezitím změnila“). Akce:
    - `doplnit`: jen změněná pole.
    - `place` (`umistit`/`presunout` na položku bez místnosti): `room_id` (where `room_id: null`), historie `source: "import"`, `transferred_at = date`, `notes: "Inventura k 30. 9. 2026"` (text z `note`, jinak tento).
    - `move`: `transferInTx(tx, { …, source: "bulk", transferredAt: date, notes })`.
    - `kusy`: `quantity` (where `quantity: oldQuantity`).
    - `vyradit`: `status: "vyřazeno"`, `disposed_at`, `disposal_reason`, `disposal_document` (where status není vyřazeno/přiřazeno/servis).
    - `zalozit`: `allocateAssetTags(tx, n)` pro řádky bez čísla (jedno volání na dávku); `equipment_items.create` s `origin_note = "[import:<source>]\n<note>"`, `invoice_number←document`, `supplier`, ceny, data, středisko, účet, `quantity`, `status: "skladem"`, `room_id` (+ historie `source: "import"`); `qr_code` generovat stejně jako `POST /api/equipment` (použít tamější funkci, ne kopírovat).
    - Audit: jeden `logEquipmentAudit({ action: "item_baseline_import", detail: { fileName, counts, rows: [{ rowNumber, action, itemId, changes }] } }, tx)` na dávku.
  - `applyBaselineImport(rows: BaselineRow[], selected: Set<number> /* rowNumber */, userId: number, fileName: string): Promise<{ applied: number; skipped: { rowNumber: number; reason: string }[]; failedBatch: number | null }>` — dávky po `BASELINE_BATCH_SIZE` vybraných řádků, každá ve vlastní `prisma.$transaction` (timeout 60 s); chyba dávky → zastaví se, `failedBatch`, předchozí dávky zůstanou (opakované spuštění je bezpečné).

- [ ] **Step 1: Failing testy** (mock `tx` s in-memory stavem jako v existujících testech data-prep): (a) dvakrát stejné řádky → podruhé `applied` prázdné, žádný druhý `create` (Review Focus 1); (b) položka změní cenu mezi náhledem a provedením → `skipped` s důvodem, cena nepřepsána (Review Focus 2); (c) `zalozit` bez čísla volá `lockAssetTagSeries` jako první příkaz a `allocateAssetTags` jednou s počtem řádků; (d) `move` zapíše historii s `transferred_at` = `2026-09-30`; (e) audit `item_baseline_import` vznikne v téže transakci.
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS, `npx tsc --noEmit` čisté.
- [ ] **Step 5: Commit** `feat(majetek): provedení převzetí stavu po dávkách`.

### Task 6: API route převzetí stavu

**Files:**
- Create: `app/api/equipment/baseline-import/route.ts`
- Test: `app/api/equipment/baseline-import/route.test.ts` (vzor `data-prep-route.test.ts`)

**Interfaces:**
- Consumes: `parseBaselineSheet`, `loadBaselineContext`, `planBaselineImport`, `computeBaselineTotals`, `applyBaselineImport`; `canAdministerEquipment`; kontrola probíhající inventury jako `inventoryInProgress()` v `app/api/equipment/data-prep/[step]/route.ts` (vytáhnout do `lib/equipment/inventory-guard.ts` a použít v obou routách).
- Produces: `POST /api/equipment/baseline-import` (multipart): `file` (max 10 MB, `.xlsx`), `mode` = `preview` | `apply`, u `apply` `rows` = JSON pole čísel řádků (max 20 000, unikátní, celá kladná). Odpovědi:
  - `preview` 200: `{ fileName, counts, totals, rows: BaselinePlanRow[] /* jen stavy apply, conflict, decide — unchanged jen v counts */, errors }`
  - `apply` 200: `{ applied, skipped, failedBatch, totals }` (totals přepočítané po zápisu)
  - 401 `Neautorizováno`, 403 `Nemáte oprávnění`, 400 s `field` (`file`/`mode`/`rows`), 409 `Probíhá inventura nebo inventarizace — převzetí stavu počká na její dokončení.`
- [ ] **Step 1: Failing testy:** 403 bez `canAdministerEquipment`; 409 při aktivní inventarizaci; `apply` s `rows: "x"` → 400 `field: "rows"`; `preview` vrátí `counts` a `totals`; `apply` přepočítá plán ze souboru (řádek, který v souboru není `apply`, se neprovede, i když je v `rows`).
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(majetek): API převzetí stavu (náhled a provedení)`.

### Task 7: Stránka Nastavení → Převzetí stavu

**Files:**
- Create: `app/(dashboard)/equipment/settings/prevzeti/page.tsx`, `BaselineImportClient.tsx`, `BaselineImportPreview.tsx`
- Modify: `app/(dashboard)/equipment/settings/page.tsx` (dlaždice „Převzetí stavu“, hint „Převzetí stavu majetku z účetní evidence a inventury (náhled → provedení)“, ikona z `lucide-react`)

**Interfaces:**
- Consumes: route z Task 6; `readApiResponse`; `xlsx` pro stažení neprovedených řádků.
- Produces: stránka jen pro `canAdministerEquipment` (jinak redirect `/equipment`).

- [ ] **Step 1:** Stránka podle vzoru `settings/ceny`: nahrání souboru → náhled:
  - souhrn po akcích (české názvy: Doplnění údajů, První umístění, Přesun, Oprava kusů, Vyřazení, Založení, K rozhodnutí) × stavy (Provede se / Beze změny / Konflikt / K rozhodnutí);
  - **kontrolní součty** (Referenční stav, Po provedení, Rozdíl z inventury, Nové bez ceny, Mimo balíček) s číslem formátovaným `12 345,67 Kč`, `ig-num` styl = `tabular-nums`, zarovnání vpravo;
  - tabulky Konflikty a K rozhodnutí (řádek, inv. číslo, název, akce, důvod);
  - zaškrtávání po akcích (výchozí: všechny akce se stavem Provede se), tlačítko „Provést vybrané (N)“ s potvrzovacím dialogem (bez `window.confirm` — vlastní dialog jako v `inventarizace/[id]/CampaignDialogs.tsx`);
  - výsledek: provedeno / přeskočeno, tlačítko „Stáhnout neprovedené řádky (Excel)“.
- [ ] **Step 2:** `npx tsc --noEmit` a `npx next lint` bez nových chyb v nových souborech.
- [ ] **Step 3: Commit** `feat(majetek): stránka Převzetí stavu`.

### Task 8: Balíček z reálných dat (MIMO repozitář)

**Files (mimo repo):**
- Create: `~/Desktop/IG/audit-majetek/skripty/prevzeti-stavu.mjs` (Node, SheetJS z `node_modules` repa přes absolutní `require`)
- Output: `~/Desktop/IG/audit-majetek/data/prevzeti-stavu-2026-09-30.xlsx` + `…-kontrola.txt` vedle něj
- Create (v repu, bez dat): `lib/equipment/baseline-import/package-smoke.test.ts` — `describe.skipIf(!process.env.BASELINE_PACKAGE)`: načte soubor z env, `parseBaselineSheet` → `errors.length === 0` a každá akce má ≥ 0 řádků (vypíše počty).

**Interfaces:**
- Consumes: formát sešitu z Task 3 (hlavička, akce, `Zdroj`).
- **Zdroje, kontrolní čísla a seznam „k rozhodnutí“ jsou v neveřejné poznámce správce majetku mimo repo** (cestu předá controller v zadání úkolu). Do repa ani do commitů z ní nic nepřepisovat; do složky se zdroji účetního projektu nic nezapisovat.

- [ ] **Step 1:** Pravidla podle specu, sekce 2 a 6:
  - `vyradit`: všechna čísla schváleného protokolu, `Datum 2026-09-30`, důvod a `Doklad = "Schválení vyřazení z majetku k 30. 9. 2026"`.
  - `doplnit`: drobný z exportu (cena za kus = cena karty / Ks podle evidence před inventurou — Ks z inventurního sešitu, sloupec „Ks“ bez značky změny, jinak 1), datum zařazení, středisko převedené, `Účet 501700`, `Poznámka` = původní místnost/pracovník/středisko z evidence; odepisovaný: cena, datum zařazení, středisko převedené, bez účtu.
  - `umistit`/`presunout` z inventury podle **kódu** místnosti (kód evidence → kód aplikace přes název/alias), nefyzické místnosti vynechat, `Datum 2026-09-30`; místnost položky v evidenci, když ji inventura nemění a je fyzická → `umistit`.
  - `kusy` (Ks a Původní ks), `zalozit` pro nálezy bez čísla (`Zdroj inventura-2026:<soubor>:<řádek>`), pro položky evidence chybějící v aplikaci (s jejich číslem a cenou) a pro zařazení 11/2026 (ceny za kus rozpočítané podle dokladů, `Zdroj zarazeni-2026-11:<doklad>:<kus>`, středisko a účet 501700 podle dokladu, datum zařazení = datum dokladu).
  - `rozhodnout`: vše ze seznamu „k rozhodnutí“ ve specu (označené k vyřazení mimo protokol, neexistující kód místnosti, duplicity/překlepy čísel, devítimístné kódy, „není moje / jiná skupina“, položky aplikace bez protějšku).
- [ ] **Step 2:** Kontrolní soubor: počty po akcích, Σ cen drobného (musí = součet exportu drobného majetku), Σ zařazení 11/2026 (musí = obrat účtu 501700 za 11/2026 z poznámky), seznam k rozhodnutí. Zápis jen do `~/Desktop/IG/audit-majetek/`.
- [ ] **Step 3:** `BASELINE_PACKAGE=~/Desktop/IG/audit-majetek/data/prevzeti-stavu-2026-09-30.xlsx npx vitest run lib/equipment/baseline-import/package-smoke.test.ts` → PASS, `errors` 0.
- [ ] **Step 4: Commit** (jen smoke test v repu) `test(majetek): kontrola balíčku převzetí stavu proti parseru`.

### Task 9: Ověření na lokální kopii DB

**Files:** žádné v repu (záznam do `~/Desktop/IG/audit-majetek/prevzeti-stavu-overeni.md`).

- [ ] **Step 1:** Záloha lokální DB (`mysqldump` do scratchpadu, heslo nikdy nevypisovat).
- [ ] **Step 2:** `npm run db:equipment-migrate`, `npx prisma generate`; nastavit start číselné řady v aplikaci na nejvyšší číslo z kontrolního souboru + 1 (UI Nastavení → Inventární čísla).
- [ ] **Step 3:** Dev server z repa na **portu 3100** (`npx next dev -p 3100`, nikdy :3000); přes Playwright nahrát balíček, uložit screenshot náhledu, provést vše ve stavu Provede se.
- [ ] **Step 4:** Kontroly SQL (jen čtení): počet a Σ aktivního drobného (`gl_account='501700'`) = reference + rozdíl z inventury; vyřazených k 30. 9. = počet položek protokolu; historie přesunů s `transferred_at` 2026-09-30; nové položky mají čísla od startu řady; druhé nahrání téhož balíčku → vše „Beze změny“ (screenshot).
- [ ] **Step 5:** Zastavit dev server na 3100 (jen jeho PID). Záznam výsledků do souboru výše.

### Task 10: Dokumentace

**Files:**
- Modify: `lib/equipment/CLAUDE.md` (nová pole a jejich význam; Převzetí stavu: pravidla doplnění jen prázdného, značka `[import:…]`, datum v historii, třetí cesta prvního umístění = převzetí stavu se `source: "import"`; číselná řada „nejvyšší použité číslo + 1“; `transferInTx`)
- Create: `docs/MODUL_MAJETEK_PREVZETI_STAVU.md` (pro správce: co balíček je, postup náhled → provedení, význam kontrolních součtů, seznam k rozhodnutí, nasazení test → produkce se zálohou a s Michalem, ruční `npm run db:equipment-migrate` při prvním nasazení) — bez skutečných dat.
- Modify: `docs/MODUL_MAJETEK_POZADAVKY.md` (odkaz)

- [ ] **Step 1:** Úpravy dokumentů. **Step 2:** `npx vitest run --exclude '.claude/**' --exclude '**/node_modules/**'` celé PASS, `npx tsc --noEmit` čisté. **Step 3: Commit** `docs(majetek): převzetí stavu majetku`.
