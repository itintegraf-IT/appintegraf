# Majetek — redesign vzhledu: implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Celý modul Majetek (31 stránek) dostane vzhled podle design systému Integraf: vlastní téma platné jen v modulu, světlý i tmavý režim, paletu B pro terénní obrazovky, vlastní sadu prvků místo nativních výběrů a kalendářů. Chování modulu se nemění.

**Architecture:**
- **Téma:** CSS proměnné s prefixem `--mj-` omezené selektorem `[data-module="majetek"]`, který nastaví layout modulu. Tmavé hodnoty platí pod `.dark` (next-themes, `attribute="class"`). Terénní varianta `[data-module-variant="teren"]` je vždy světlá. Písma se načítají lokálně přes `next/font/local`.
- **Sada prvků:** v `app/(dashboard)/equipment/_components/ui/` nad knihovnami, které už v projektu jsou. Stránky se přestavují ve 3 vlnách podle 6 schválených vzorů.

**Tech Stack:**
- Next.js 16.1 (App Router), React, Tailwind 4, next-themes;
- `@radix-ui/react-popover`, `cmdk`, `react-day-picker` 9, `lucide-react`;
- vitest (prostředí `node`) a Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-majetek-redesign-design.md` (schválený 12. 12. 2026). Vzory jsou na plátně „Majetek — návrh nového vzhledu“: https://claude.ai/artifact/DkFcmKim6aQKDyfveMSR61 (artboardy Main, Main-tmavy, Detail, Detail-tmavy, Formular, Inventarizace, Nastaveni, Protokol = Reporty, Sken-teren, Inventura-teren). Implementer si vzor přečte přes `mcp__claude-artifacts__read_file` (slug `6737a762-5883-46a9-b1f1-c293bce2ea0a`, cesta `project/<Artboard>.dc.html`). Zdroj tokenů je design systém „Integraf“ (slug `0f6bde4b-a222-4d35-bd57-56282bb153ad`, `project/tokens.json`, `project/components/bundle.css`).

## Global Constraints

**Chování a rozsah**
- **Chování se nemění:** stejná data, oprávnění, API, akce, validace, texty chyb, URL a parametry URL.
- **Žádné nové funkce.** Výběr je jen jednohodnotový. Seznam zůstává bez sloupce Místnost.
- **Stávající testy:**
  - vitest projde beze změny očekávání, upravit se smí jen selektory vázané na vzhled;
  - výjimkou jsou 2 známé předexistující selhání v `lib/iml/order-list-query.test.ts` (Michalův modul), ta neřešit.

**Co se nesmí měnit**
- Nezasahovat do:
  - `components/ui/`, `app/globals.css`, `app/layout.tsx`, `components/providers.tsx`, `components/layout/**`;
  - `prisma/schema.prisma`, `lib/equipment/access.ts`, `lib/equipment/**` (logika);
  - souborů jiných modulů;
  - sdíleného `lib/equipment-request-labels.ts` (obarvení stavů požadavků řešit v modulu).
- Modul čte data přes server komponenty a mění je přes `app/api/equipment/**` + `fetch()` + `router.refresh()`. Žádné Server Actions. Klient čte odpovědi přes `readApiResponse`.
- Nové npm závislosti jen se souhlasem Vojty. Plán žádnou nepotřebuje.
- Vytištěné protokoly (`protokol/protocol-print.css`) a tisk štítků se nemění. Přestyluje se jen obrazovka kolem nich.

**Vzhled**
- **Tokeny** (hodnoty z `tokens.json` design systému):
  - primární červená `#D00016` jen na jedné hlavní akci obrazovky, aktivní navigaci a vybrané záložce;
  - fokus je 2px linka s odsazením 2 px a není červený;
  - rohy 4 px (pole, tlačítka) a 8 px (karty);
  - linky místo stínů; `shadow-pop` jen pro plovoucí vrstvy (popover, dialog).
- **Písma:** Raleway 700/800 (nadpisy, s `font-variant-numeric: lining-nums`), Lato 400/700/900 (text). Čísla mají `tabular-nums`. Soubory woff2 jsou v repozitáři (OFL), načtené přes `next/font/local`. Žádné `next/font/google`.
- **Paleta B pro terénní obrazovky:**
  - tlačítka `#0054B3`, červená jen pro „Chybí“;
  - plné stavové štítky, červený proužek značky v hlavičce;
  - vždy světlá.

  Terénní obrazovky jsou celé stránky Sken (`scan`), Přesun (`presun`) a `/q/[code]`. Na stránce `inventura/[id]` jsou terénní jen panely `InventoryFieldClient` a `RoomsPanel`.

**Texty a navigace**
- Formáty: `12 480 ks`, `18. 11. 2026`, `76 500,00 Kč`. Hodnota data v datech a formulářích zůstává ISO `YYYY-MM-DD`.
- Zkratky: `metaKey||ctrlKey`, v UI „Ctrl+K“ (aplikace běží hlavně na Windows).
- Navigace modulu:
  - sekce Evidence (Přehled, Skladem, Místnosti, Půdorys, Přiřazení), Pohyby (Přesun, odkaz na Požadavky = záložka Přehledu), Inventura (Inventura, Inventarizace) a Reporty; tlačítko Skenovat a ikona Nastavení;
  - viditelnost odkazů zůstává jako dnes: Inventarizace jen `canManageRegister`, Skladem a Nastavení jen `canAdmin`, ostatní všichni;
  - žádný dnešní odkaz nezmizí.

**Repozitář a vydání**
- Repozitář je veřejný: žádná interní data ani skutečná jména v kódu, testech a fixture. Push dělá Vojta.
- Všechny vlny se vydají najednou. Po každé vlně je modul na lokální kopii DB plně funkční.

## Review Focus

1. **Odeslání formuláře po náhradě nativního prvku:** stejné jméno pole a stejný tvar hodnoty (`""` pro „Vše“ nebo prázdno, ISO datum, řetězec id). Testy: Task 3 a Task 4 (skryté pole `name`), Task 6 (strážní test).
2. **Tmavý režim přepnutý za běhu:**
   - Majetek přepne barvy;
   - terénní obrazovky zůstanou světlé;
   - jiné moduly se nezmění.

   Test: Task 1 (CSS kontrola) a Task 7 (snímky světle i tmavě).
3. **Výběr a kalendář z klávesnice:** šipky, Enter, Escape, psaní pro hledání s diakritikou i bez („mistnost“ najde „Místnost“) a viditelný ne-červený fokus. Test: Task 3 a Task 4 (Playwright).
4. **Viditelnost navigace podle oprávnění:** uživatel bez práv správce nevidí Skladem / Nastavení / Inventarizaci a žádný odkaz nezmizel. Test: Task 5.
5. **Dlouhé názvy a velká čísla v tabulkách:** název položky přes 80 znaků a částky v milionech nerozbijí řádek. Text se zkrátí s `title` a čísla jsou zarovnaná vpravo s `tabular-nums`. Test: Task 8 (snímek s takovým záznamem na kopii DB).

---

## Struktura souborů

- `app/(dashboard)/equipment/_theme/`:
  - `fonts/*.woff2`;
  - `fonts.ts` (instance `next/font/local`);
  - `majetek-theme.css` (tokeny světle/tmavě/terén + základní pravidla v rozsahu modulu);
  - `theme.test.ts`.
- `app/(dashboard)/equipment/_components/ui/` (sada prvků, každý soubor jedna komponenta):
  - `Button.tsx`, `Field.tsx` (Label, Input, Textarea, chyba u pole);
  - `Select.tsx`, `DateInput.tsx`, `Table.tsx`;
  - `Badge.tsx`, `Chip.tsx`, `Tabs.tsx` (Tabs i SubNav);
  - `KeyValue.tsx`, `Card.tsx`, `Alert.tsx`;
  - `date-cz.ts` (formát a parsování data);
  - `*.test.ts(x)`.
- `app/(dashboard)/equipment/_components/EquipmentModuleNav.tsx`: přepis. Navigace je jako čistá data v `module-nav.ts` + `module-nav.test.ts`.
- `e2e/majetek-ui.spec.ts`: klávesnicové testy prvků a snímky obrazovek. Spouští se proti lokální instanci s env `PLAYWRIGHT_BASE_URL`, `MAJETEK_E2E_USER` a `MAJETEK_E2E_PASS`. Snímky jdou mimo repozitář (`MAJETEK_SNIMKY_DIR`).
- Stránky a jejich klientské komponenty se upravují na místě. Rozhraní (props) zůstává, kde to jde.

Testy komponent: vitest běží v prostředí `node` bez jsdom a testing-library (nové závislosti nepřidávat). Komponenty se proto testují přes `renderToStaticMarkup` z `react-dom/server` (značky, atributy, skrytá pole) a čisté funkce přímo. Interakce testuje Playwright v `e2e/majetek-ui.spec.ts`.

Příkazy:
- `npx vitest run <cesta>`
- `npx tsc --noEmit`
- `npm run build`
- e2e: `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3100 MAJETEK_E2E_USER=… MAJETEK_E2E_PASS=… npx playwright test e2e/majetek-ui.spec.ts`

Instanci na :3100 nad kopií DB (`appintegraf_overeni_ukazka`) spouští controller. Implementer ji nespouští ani neukončuje a `.env` nečte ani nemění.

---

## Vlna 0 — základ

### Task 1: Téma modulu a písma

**Files:**
- Create: `app/(dashboard)/equipment/_theme/fonts/` (Raleway-700, Raleway-800, Lato-400, Lato-700, Lato-900 woff2, latin + latin-ext), `_theme/fonts.ts`, `_theme/majetek-theme.css`, `_theme/theme.test.ts`
- Modify: `app/(dashboard)/equipment/layout.tsx`

**Interfaces:**
- Produces:
  - CSS proměnné (všechny s prefixem `--mj-`):
    - `--mj-surface`, `--mj-surface-raised`, `--mj-surface-sunken`
    - `--mj-ink`, `--mj-ink-muted`
    - `--mj-line`, `--mj-line-strong`
    - `--mj-primary`, `--mj-primary-hover`, `--mj-primary-text`, `--mj-on-primary`
    - `--mj-success`, `--mj-warning`, `--mj-danger`, `--mj-info` a jejich `*-soft`
    - `--mj-focus`
    - `--mj-radius-md: 4px`, `--mj-radius-lg: 8px`
    - `--mj-shadow-pop`
    - `--mj-font-heading`, `--mj-font-body`
  - Terénní varianta přidává `--mj-field-action: #0054B3`.
  - Atributy:
    - `data-module="majetek"` na obalu v layoutu;
    - `data-module-variant="teren"` přidávají stránky a panely ve vlně 2.
  - `export const majetekFontClass: string` z `fonts.ts`: třídy proměnných písem pro obal.

- [ ] **Step 1: Napsat test `theme.test.ts`**, který čte `majetek-theme.css` jako text a ověřuje:
  - každé pravidlo začíná `[data-module="majetek"]`, `.dark [data-module="majetek"]` nebo `[data-module-variant="teren"]`;
  - každý token z výčtu výše je definovaný ve světlém i tmavém bloku;
  - blok `[data-module-variant="teren"]` znovu nastavuje světlé hodnoty a má vyšší specificitu než `.dark [data-module="majetek"]`, tj. selektor `.dark [data-module="majetek"] [data-module-variant="teren"], [data-module="majetek"] [data-module-variant="teren"], [data-module-variant="teren"]`;
  - soubor neobsahuje `@import url(` ani `fonts.googleapis`;
  - `--mj-primary` je ve světlém bloku `#D00016` a `--mj-field-action` je `#0054B3`.
- [ ] **Step 2:** `npx vitest run "app/(dashboard)/equipment/_theme"` → FAIL (soubor neexistuje).
- [ ] **Step 3: Implementovat.**
  - Hodnoty vzít z `tokens.json` design systému Integraf (světlé i tmavé).
  - Základní pravidla v rozsahu modulu: barva textu a pozadí obalu, `font-family` těla `var(--mj-font-body)`, nadpisy `h1–h3` `var(--mj-font-heading)` + `lining-nums`, fokus `:focus-visible { outline: 2px solid var(--mj-focus); outline-offset: 2px }`.
  - `fonts.ts`: `next/font/local` s `variable: "--mj-font-heading"` a `"--mj-font-body"`.
  - Layout obalí `children` i navigaci elementem `<div data-module="majetek" className={majetekFontClass}>`.
  - CSS se importuje v `layout.tsx` modulu.
- [ ] **Step 4:** test → PASS; `npx tsc --noEmit` → 0 chyb; `npm run build` → OK, ve výstupu buildu není požadavek na Google Fonts.
- [ ] **Step 5: Commit** `feat(majetek): téma modulu podle design systému Integraf a lokální písma`.

### Task 2: Základní prvky sady

**Files:**
- Create: `_components/ui/Button.tsx`, `Field.tsx`, `Badge.tsx`, `Chip.tsx`, `Tabs.tsx`, `KeyValue.tsx`, `Card.tsx`, `Alert.tsx`, `ui.test.tsx`

**Interfaces:**
- Produces:
  - `Button` — props `{ variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "md" | "sm"; asChild?: false }` + `ButtonHTMLAttributes`. Výchozí `variant="secondary"`, `type="button"`. Varianta pro odkaz: `ButtonLink` (props `next/link`).
  - Pole:
    - `Label({ htmlFor, children, required? })`;
    - `Input` a `Textarea` (atributy elementu + `invalid?: boolean`);
    - `FieldError({ id, children })`;
    - `Field({ label, htmlFor, error?, hint?, required?, children })`. Propojí `aria-describedby` a `aria-invalid` na první vstup přes kontext.
  - `Badge({ tone: "neutral" | "success" | "warning" | "danger" | "info"; solid?: boolean; children })`. `solid` je pro terén.
  - `Chip({ active?: boolean; children; ...button })`.
  - `Tabs({ items: { href?: string; value?: string; label: string; active: boolean; count?: number }[]; ariaLabel: string; onSelect?: (value) => void })` a `SubNav` (stejná data, styl podnavigace).
  - `KeyValue({ rows: { label: string; value: ReactNode }[] })`.
  - `Card({ title?: string; actions?: ReactNode; children })`.
  - `Alert({ tone; title?; children })`. Ikona a slovo jsou u `danger` povinné.

- [ ] **Step 1: Napsat `ui.test.tsx`** (`renderToStaticMarkup`):
  - `Button` primární používá `var(--mj-primary)` a sekundární ne;
  - výchozí `type="button"`;
  - `Field` s `error="Povinné pole"` vyrenderuje vstup s `aria-invalid="true"` a `aria-describedby` = id chyby;
  - `Badge tone="danger"` obsahuje ikonu (`<svg`);
  - `Tabs` označí aktivní položku `aria-current="page"` (odkazy) nebo `aria-selected="true"` (hodnoty);
  - žádný prvek nemá v třídách `shadow` kromě budoucích plovoucích vrstev.
- [ ] **Step 2:** `npx vitest run "app/(dashboard)/equipment/_components/ui"` → FAIL.
- [ ] **Step 3: Implementovat** Tailwind třídami nad proměnnými `--mj-*` (např. `bg-[var(--mj-surface-raised)]`) podle tříd `ig-btn`, `ig-badge`, `ig-table` atd. z `bundle.css` a artboardů plátna. Ikony z `lucide-react` (16 px, tloušťka 2).
- [ ] **Step 4:** test → PASS; tsc → 0 chyb.
- [ ] **Step 5: Commit** `feat(majetek): základní prvky sady modulu`.

### Task 3: Výběr s vyhledáváním (`Select`)

**Files:**
- Create: `_components/ui/Select.tsx`, `_components/ui/select.test.tsx`
- Modify: `_components/EquipmentFilterCombobox.tsx` (stane se tenkým obalem nad `Select`, se stejnými props a stejným exportem `normalizeEquipmentSearch`)
- Test: `e2e/majetek-ui.spec.ts` (založit; blok „Select“)

**Interfaces:**
- Consumes: `normalizeEquipmentSearch` z `EquipmentFilterCombobox.tsx`.
- Produces: `Select` s props:

  ```
  {
    options: { value: string; label: string; group?: string; disabled?: boolean }[];
    value: string;
    onChange: (value: string) => void;
    id?: string;
    name?: string;
    placeholder?: string;
    allLabel?: string;
    searchable?: boolean;
    required?: boolean;
    disabled?: boolean;
    invalid?: boolean;
    "aria-label"?: string;
    "aria-describedby"?: string;
  }
  ```

  - Prázdná hodnota `""` znamená „nevybráno / Vše“.
  - Když je zadané `allLabel`, je první volbou s hodnotou `""`.
  - S `name` vyrenderuje `<input type="hidden" name={name} value={value}>`, aby FormData a stávající čtení formulářů fungovaly beze změny.
  - `searchable` je výchozí `true`, když je voleb víc než 8.

- [ ] **Step 1: Napsat `select.test.tsx`** (`renderToStaticMarkup`):
  - se `value="2015"` a volbou `{value:"2015",label:"2015 Kancelář"}` je ve spouštěči text „2015 Kancelář“;
  - s `name="room_id"` je skryté pole s `value="2015"`;
  - s `value=""` a `allLabel="Vše"` je ve spouštěči „Vše“ a skryté pole má `value=""`;
  - spouštěč je `<button` s `aria-haspopup="listbox"` a `aria-expanded="false"`.

  Ve stejném souboru čistá funkce `filterSelectOptions(options, query)`, kterou `Select` používá:
  - `"mistnost"` najde `"Místnost"`;
  - `""` vrátí vše;
  - volby si zachovají skupinu.
- [ ] **Step 2: Napsat e2e blok „Select“** na `/equipment` (filtr skupiny):
  - klik otevře seznam;
  - psaní `"nara"` zúží volby na skupiny obsahující „nářadí“ / „naradi“;
  - `ArrowDown` a `Enter` vybere volbu a URL dostane stejný parametr jako dnes;
  - `Escape` zavře seznam a fokus se vrátí na spouštěč;
  - fokus má vypočtenou barvu obrysu různou od `rgb(208, 0, 22)`.
- [ ] **Step 3:** vitest → FAIL.
- [ ] **Step 4: Implementovat.**
  - `@radix-ui/react-popover` pro plovoucí vrstvu (stín `--mj-shadow-pop`) a `cmdk` pro seznam, hledání a klávesnici. Skupiny jsou `cmdk` `Command.Group` podle `group`.
  - `EquipmentFilterCombobox` vrací `<Select …>` se stejným chováním:
    - `allLabel` výchozí jako dnes;
    - `onChange` se volá se stejnými hodnotami.
- [ ] **Step 5:** vitest → PASS; tsc → 0. Controller spustí e2e blok proti :3100 → PASS.
- [ ] **Step 6: Commit** `feat(majetek): výběr s vyhledáváním místo nativního selectu`.

### Task 4: Výběr data (`DateInput`)

**Files:**
- Create: `_components/ui/date-cz.ts`, `_components/ui/DateInput.tsx`, `_components/ui/date.test.tsx`
- Test: `e2e/majetek-ui.spec.ts` (blok „DateInput“)

**Interfaces:**
- Produces:
  - `formatCzDate(iso: string): string` — `"2026-10-01"` → `"1. 10. 2026"`, `""` → `""`.
  - `parseCzDate(text: string): string | null` — přijímá `"1. 10. 2026"`, `"1.10.2026"` a `"01.10.2026"` → `"2026-10-01"`; neplatné → `null`.
  - `DateInput` s props `{ value: string; onChange: (iso: string) => void; id?; name?; required?; disabled?; invalid?; min?: string; max?: string; "aria-describedby"? }`.
    - `value` a `onChange` pracují s ISO `YYYY-MM-DD`, stejně jako `input[type=date].value`.
    - S `name` vyrenderuje skryté pole s ISO hodnotou.
    - Textové pole přijímá ruční zápis.
    - Tlačítko otevře `react-day-picker` 9 (`locale` cs, `weekStartsOn: 1`) v `@radix-ui/react-popover`.

- [ ] **Step 1: Napsat test.**
  - `parseCzDate("31. 2. 2026") === null`
  - `parseCzDate("1.10.2026") === "2026-10-01"`
  - `parseCzDate("2026-10-01") === null` (pole očekává český zápis)
  - `formatCzDate("2026-09-30") === "30. 9. 2026"`
  - markup `DateInput value="2026-09-30" name="in_service_date"`: viditelné pole `value="30. 9. 2026"` a skryté pole `value="2026-09-30"`.
- [ ] **Step 2: Napsat e2e blok „DateInput“** na formuláři přidání položky:
  - zápis `"1.10.2026"` a Tab ukáže `"1. 10. 2026"`;
  - otevření kalendáře ukáže pondělí jako první sloupec a výběr dne zapíše datum;
  - neplatný zápis ukáže chybu u pole a formulář se neodešle.
- [ ] **Step 3:** vitest → FAIL. **Step 4:** implementovat. **Step 5:** vitest → PASS, tsc → 0, e2e (controller) → PASS.
- [ ] **Step 6: Commit** `feat(majetek): český výběr data místo nativního kalendáře`.

### Task 5: Tabulka, dialog a navigace modulu

**Files:**
- Create: `_components/ui/Table.tsx`, `_components/module-nav.ts`, `_components/module-nav.test.ts`
- Modify: `_components/EquipmentModuleNav.tsx`, `_components/EquipmentDialog.tsx` (jen vzhled, props beze změny)

**Interfaces:**
- Produces:
  - `Table`, `THead`, `TBody`, `TR`, `TH`, `TD` s props `{ numeric?: boolean; dense?: boolean }`. `numeric` zarovná vpravo s `tabular-nums`. `TD` má `truncate?: boolean` → `title` z textu.
  - `buildModuleNav(p: { canAdmin: boolean; canManageRegister: boolean }): { sections: { id: "evidence" | "pohyby" | "inventura" | "reporty"; label: string; href: string; subnav: { href: string; label: string }[] }[]; scanHref: "/equipment/scan"; settingsHref: string | null }`.

- [ ] **Step 1: Napsat `module-nav.test.ts`.** Test obsahuje výčet dnešních odkazů a podmínek, přepsaný z `git show HEAD:"app/(dashboard)/equipment/_components/EquipmentModuleNav.tsx"`:
  - všem: `/equipment`, `/equipment/prirazeni`, `/equipment/rooms`, `/equipment/plan`, `/equipment/scan`, `/equipment/presun`, `/equipment/inventura`, `/equipment/reporty`;
  - `canManageRegister`: `/equipment/inventarizace`;
  - `canAdmin`: `/equipment?scope=all&no_holder=1` a `/equipment/settings`.

  Pro všechny 4 kombinace oprávnění ověřit:
  - množina odkazů z `buildModuleNav` = množina dnešních viditelných odkazů;
  - Skladem je v `subnav` Evidence;
  - Inventarizace je v `subnav` sekce Inventura;
  - `settingsHref` je `null` bez `canAdmin`.
- [ ] **Step 2:** → FAIL. **Step 3:** implementovat `buildModuleNav`. `EquipmentModuleNav` (props beze změny) vykreslí horní lištu (sekce, Skenovat, ikona Nastavení) a podnavigaci aktivní sekce podle artboardu Main. Pravidla zvýraznění aktivní položky (včetně Přehled vs. Skladem) zachovat. `EquipmentDialog` přestylovat (karta 8 px, `--mj-shadow-pop`, tlačítka sady).
- [ ] **Step 4:** test → PASS; tsc → 0.
- [ ] **Step 5: Commit** `feat(majetek): navigace modulu po sekcích, tabulka a dialog v novém vzhledu`.

### Task 6: Náhrada všech nativních výběrů a kalendářů v modulu

**Files:**
- Modify (dnešní výskyty `<select` / `type="date"`):
  - `EquipmentListClient.tsx`, `EquipmentPrirazeniClient.tsx`, `EquipmentRequestsTab.tsx`
  - `[id]/EquipmentAssignClient.tsx`, `[id]/edit/EditEquipmentForm.tsx`, `add/AddEquipmentForm.tsx`
  - `_components/EquipmentDocumentsPanel.tsx`, `_components/EquipmentResponsibleEditor.tsx`, `_components/EquipmentTransferModal.tsx`
  - `inventarizace/CampaignCreateForm.tsx`, `inventura/InventuraClient.tsx`
  - `plan/FloorPlanClient.tsx`, `presun/page.tsx`, `reporty/page.tsx`, `rooms/[id]/page.tsx`
  - `settings/access/AccessSettingsClient.tsx`, `settings/categories/CategoriesSettingsClient.tsx`, `settings/labels/LabelsSettingsClient.tsx`, `settings/notifications/NotificationsSettingsClient.tsx`
  - `app/public/equipment-request/PublicEquipmentRequestForm.tsx`
- Create: `app/(dashboard)/equipment/_components/ui/no-native-controls.test.ts`

**Interfaces:**
- Consumes: `Select` (Task 3), `DateInput` (Task 4).

- [ ] **Step 1: Napsat strážní test `no-native-controls.test.ts`.** Projde `*.tsx` v `app/(dashboard)/equipment/**`, `app/(dashboard)/q/**` a `app/public/equipment-request/**` (kromě `*.test.tsx`) a ověří, že nikde není `<select` ani `type="date"`.
- [ ] **Step 2:** → FAIL (vypíše 20 souborů).
- [ ] **Step 3: Nahradit.**
  - Každý `<select name=…>` → `Select` se stejným `name`, stejnými hodnotami voleb a stejným `onChange` tvarem. Hodnota zůstává řetězec, prázdno je `""`.
  - Každý `input type="date"` → `DateInput` se stejným `name` a ISO hodnotou.
  - Serverové stránky (`presun/page.tsx`, `reporty/page.tsx`, `rooms/[id]/page.tsx`), kde select odesílá GET formulář: použít `Select` s `name` uvnitř malé klientské komponenty, která formulář odešle jako dnes, takže výsledná URL se nezmění.
- [ ] **Step 4:** strážní test → PASS; `npx vitest run "app/(dashboard)/equipment" lib/equipment` → stejný počet úspěšných testů jako před úkolem; tsc → 0; build → OK.
- [ ] **Step 5: Commit** `refactor(majetek): vlastní výběry a kalendáře místo nativních prvků`.

### Task 7: Snímkovací běh pro vizuální ověření

**Files:**
- Modify: `e2e/majetek-ui.spec.ts` (blok „Snímky“)

**Interfaces:**
- Produces:
  - test `snímky modulu`;
  - env `MAJETEK_SNIMKY_DIR` (povinný, mimo repozitář) a `MAJETEK_SNIMKY_VLNA` (`0` až `3`, filtr tras);
  - výstup `<dir>/<vlna>/<trasa>-<svetly|tmavy>-<1366|1920|390>.png`.

- [ ] **Step 1: Napsat blok.**
  - Přihlásí se přes `/login` s `MAJETEK_E2E_USER` / `MAJETEK_E2E_PASS`.
  - Projde trasy z tabulky v sekci „Mapa stránek“ (pole `ROUTES` v testu: trasa, vlna, `teren: boolean`). Id položky, místnosti, inventury a kampaně vezme z první položky seznamu nebo detailu, aby se neopíraly o konkrétní data.
  - Pro každou trasu udělá snímky ve světlém i tmavém režimu (`localStorage.theme`) na šířce 1366 i 1920. Terénní trasy navíc na 390 a jen světle.
  - Přidá kontrolní snímek `/vyroba` světle i tmavě, aby bylo vidět, že se jiný modul nezměnil.
  - Ověří, že `[data-module="majetek"]` existuje na každé trase modulu a na `/vyroba` neexistuje.
- [ ] **Step 2:** Controller spustí se `MAJETEK_SNIMKY_VLNA=0` proti :3100 → PASS a snímky vzniknou.
- [ ] **Step 3: Commit** `test(majetek): snímkovací běh pro vizuální ověření redesignu`.

**Konec vlny 0:**
- vitest (kromě 2 známých IML) → PASS, tsc → 0, build → OK;
- snímky vlny 0 ukázat Vojtovi;
- nezávislá kontrola.

---

## Mapa stránek (trasa → vzor → vlna)

| Trasa | Vzor (artboard) | Vlna | Terén |
|---|---|---|---|
| `/equipment` (+ záložka Požadavky, Skladem) | Main | 1 | |
| `/equipment/[id]` | Detail | 1 | |
| `/equipment/add`, `/equipment/[id]/edit` | Formular | 1 | |
| `/equipment/rooms`, `/equipment/rooms/[id]` | Main (tabulka) / Detail (hlavička + KeyValue) | 1 | |
| `/equipment/plan` | Main (lišta) — plátno půdorysu beze změny logiky | 1 | |
| `/equipment/prirazeni` | Main | 2 | |
| `/equipment/presun` | Sken-teren | 2 | ano |
| `/equipment/scan` | Sken-teren | 2 | ano |
| `/q/[code]` | Sken-teren | 2 | ano |
| `/equipment/protokol/predani`, `/vraceni`, `/presun-mistnosti` | Protokol (lišta), list beze změny | 2 | |
| `/equipment/inventura` | Main | 2 | |
| `/equipment/inventura/[id]` | Inventarizace (kancelář) + Inventura-teren (panely `InventoryFieldClient`, `RoomsPanel`) | 2 | panely |
| `/equipment/inventarizace`, `/equipment/inventarizace/[id]` | Inventarizace | 2 | |
| `/equipment/settings` + `numbering`, `categories`, `labels`, `notifications`, `access`, `ceny`, `prevzeti`, `data-prep`, `qr-pool` | Nastaveni | 3 | |
| `/equipment/import` | Nastaveni | 3 | |
| `/equipment/reporty` | Protokol (= Reporty) | 3 | |
| `/public/equipment-request` | jen téma (mimo layout modulu) | 3 | |

---

## Vlna 1 — denní práce

Společné pro Tasky 8–11:
- Stránku přestavět podle uvedeného artboardu ze sady prvků (Tasky 2–5). Datové dotazy, props, akce a texty zůstávají.
- Před úpravou si implementer zapíše seznam akcí a dat stránky (tlačítka, odkazy, pole, sloupce, prázdné stavy, chybové stavy) z dnešního kódu. Po úpravě ověří, že je seznam úplný, a v reportu ho uvede jako tabulku „dnes → po“.
- Přidat do `module-nav` / komponent jen to, co dnešní stránka má.

### Task 8: Přehled evidence (`/equipment`) včetně Požadavků a Skladem

**Files:** Modify `page.tsx`, `EquipmentListClient.tsx`, `EquipmentRequestsTab.tsx`, `EquipmentTableActions.tsx`, `_components/EquipmentCodeBadge.tsx`

- [ ] **Step 1:** Seznam akcí a dat (viz společné).
- [ ] **Step 2: Přestavět podle artboardu Main.**
  - Záložky Vybavení / Požadavky, rychlé filtry, hromadné akce nad výběrem, řazení a přepínač Seznam / Karty jako dnes.
  - Tabulka z `Table` s `numeric` u cen a dat a `truncate` u názvu.
  - Primární akce „Přidat položku“ jen pro ty, kdo ji vidí dnes.
- [ ] **Step 3:** vitest → stejné výsledky; tsc → 0.
- [ ] **Step 4: Ověření Review Focus 5.** Controller na kopii DB dočasně založí položku s názvem o 90 znacích a cenou 12 345 678,90 Kč a spustí snímky vlny 1. Řádek tabulky se nerozbije a název má `title`. Položku pak vyřadit nebo kopii DB zahodit.
- [ ] **Step 5: Commit** `feat(majetek): přehled evidence v novém vzhledu`.

### Task 9: Detail položky (`/equipment/[id]`)

**Files:** Modify `[id]/page.tsx`, `[id]/EquipmentAssignClient.tsx` a komponenty detailu: `EquipmentDocumentsPanel`, `EquipmentPhotoGallery`, `EquipmentResponsibleEditor`, `EquipmentTransferModal`, `LabelPrintButton`, `LabelPrintDialog`, další komponenty v `[id]/`.

- [ ] **Step 1:** Seznam akcí a dat. **Step 2:** Přestavět podle artboardu Detail: hlavička s inv. číslem a stavem, akce, `KeyValue` Přehled a Nákup a hodnota, historie, fotky, dokumenty, QR, držitel s protokoly, zodpovědná osoba, poznámky. Jedna primární akce „Upravit“. **Step 3:** vitest, tsc. **Step 4: Commit** `feat(majetek): detail položky v novém vzhledu`.

### Task 10: Formuláře přidání a úpravy

**Files:** Modify `add/page.tsx`, `add/AddEquipmentForm.tsx`, `[id]/edit/page.tsx`, `[id]/edit/EditEquipmentForm.tsx`

- [ ] **Step 1:** Seznam polí a validací. **Step 2:** Přestavět podle artboardu Formular z `Field`, `Input`, `Select`, `DateInput`. Chyby z API (`field`) se ukazují u pole přes `Field error`. Pořadí a jména polí beze změny. **Step 3:** vitest, tsc. Controller ověří přidání a úpravu položky na kopii DB: uložená data jsou shodná jako před redesignem. **Step 4: Commit** `feat(majetek): formuláře položky v novém vzhledu`.

### Task 11: Místnosti a půdorys

**Files:** Modify `rooms/page.tsx`, `rooms/RoomsClient.tsx`, `rooms/[id]/page.tsx` a jeho komponenty, `plan/page.tsx`, `plan/FloorPlanClient.tsx`. U půdorysu jen lišta, ovládací prvky a panely. Kreslení a logika půdorysu beze změny.

- [ ] **Step 1:** Seznam akcí a dat. **Step 2:** Přestavět (Main tabulka pro seznam místností, Detail hlavička + `KeyValue` pro detail místnosti). **Step 3:** vitest, tsc. **Step 4: Commit** `feat(majetek): místnosti a půdorys v novém vzhledu`.

**Konec vlny 1:**
- vitest, tsc, build;
- controller spustí snímky vlny 1 (světle, tmavě, 1366 / 1920) a ukáže je Vojtovi;
- nezávislá kontrola;
- ruční průchod na kopii DB: přidat položku, upravit, přiřadit, vrátit, přesunout z detailu.

---

## Vlna 2 — pohyby a inventura

### Task 12: Terénní obrazovky v paletě B (Sken, Přesun, `/q/[code]`)

**Files:**
- Modify: `scan/page.tsx` (+ jeho klientské komponenty), `presun/page.tsx` (+ klient), `app/(dashboard)/q/[code]/page.tsx` (+ klient), `_components/QrCameraReader.tsx` (jen vzhled)
- Test: `_theme/theme.test.ts` (rozšířit)

**Interfaces:**
- Consumes: téma (Task 1).
- `/q/[code]` je mimo layout modulu. Obal `data-module="majetek" data-module-variant="teren"` a třídu písem si přidá sám. Stránky `scan` a `presun` přidají `data-module-variant="teren"` na svůj kořen.

- [ ] **Step 1: Rozšířit test o kontrolu, že terénní stránky mají variantu B.** Zdrojové soubory `scan/page.tsx`, `presun/page.tsx` a `q/[code]/page.tsx` obsahují `data-module-variant="teren"`. CSS ve variantě terén nastavuje `--mj-field-action` a tlačítko `primary` ve variantě terén používá `--mj-field-action`, ne `--mj-primary`.
- [ ] **Step 2:** → FAIL. **Step 3:** Přestavět podle artboardu Sken-teren: dotykové cíle ≥ 44 px, plné štítky, červená jen „Chybí“, proužek značky v hlavičce. **Step 4:** test → PASS, tsc. **Step 5: Commit** `feat(majetek): terénní obrazovky v paletě B`.

### Task 13: Přiřazení a obrazovky protokolů

**Files:** Modify `prirazeni/page.tsx`, `EquipmentPrirazeniClient.tsx`, `protokol/*/page.tsx` a `ProtocolPrintBar`. `protokol/protocol-print.css` a obsah tištěného listu **neměnit**.

- [ ] **Step 1:** Seznam akcí a dat. **Step 2:** Přiřazení podle Main, lišta protokolů podle Protokol.
- [ ] **Step 3: Test.** Do `no-native-controls.test.ts` přidat kontrolu, že `protokol/protocol-print.css` má stejný SHA-256 jako ve výchozím commitu plánu (zapsat ho do testu jako konstantu).
- [ ] **Step 4:** vitest, tsc. **Step 5: Commit** `feat(majetek): přiřazení a obrazovky protokolů v novém vzhledu`.

### Task 14: Inventura a inventarizace

**Files:** Modify `inventura/page.tsx`, `inventura/InventuraClient.tsx`, `inventura/[id]/**` (`InventoryFieldClient`, `RoomsPanel`, `FieldDialogs`, `DifferencesPanel`, `DocumentPanel` …), `inventarizace/page.tsx`, `inventarizace/CampaignCreateForm.tsx`, `inventarizace/[id]/**`

- [ ] **Step 1:** Seznam akcí a dat. U inventury i stavy (zahájení, práce v místnostech, revize, odevzdání, uzamčení) a oprávnění.
- [ ] **Step 2: Přestavět.**
  - `InventoryFieldClient` a `RoomsPanel` dostanou `data-module-variant="teren"` a vzhled podle Inventura-teren: Nalezeno / Chybí / Nalezeno jinde, spodní lišta Hotovo v místnosti / Skenovat.
  - Kancelářská část a obě stránky inventarizace podle artboardu Inventarizace.
- [ ] **Step 3:** Rozšířit `theme.test.ts`: `InventoryFieldClient.tsx` a `RoomsPanel.tsx` obsahují `data-module-variant="teren"`, `DifferencesPanel.tsx` ne.
- [ ] **Step 4:** vitest, tsc. Controller na kopii DB projde zahájení inventury, sken položky v místnosti, rozdíl a odevzdání.
- [ ] **Step 5: Commit** `feat(majetek): inventura a inventarizace v novém vzhledu`.

**Konec vlny 2:**
- vitest, tsc, build;
- snímky vlny 2 (terén i na 390, jen světle) ukázat Vojtovi;
- nezávislá kontrola;
- ruční průchod: sken + přesun s protokolem, tisk protokolu (list beze změny).

---

## Vlna 3 — správa

### Task 15: Nastavení a import

**Files:**
- Create: `settings/_components/SettingsShell.tsx` (levé menu nastavení podle artboardu Nastaveni + obsah)
- Modify: `settings/page.tsx` a všech 9 podstránek (`numbering`, `categories`, `labels`, `notifications`, `access`, `ceny`, `prevzeti`, `data-prep`, `qr-pool`) včetně jejich `*Client.tsx`; `import/page.tsx` (+ klient)

**Interfaces:**
- Produces: `SettingsShell({ active: string; canAdmin: boolean; children })`. Položky menu jsou stejné stránky jako dnešní rozcestník `settings/page.tsx`. Skrytý Fond QR zůstává skrytý stejně jako dnes, tedy bez odkazu, pokud ho dnes rozcestník nemá.

- [ ] **Step 1:** Seznam stránek a odkazů z dnešního `settings/page.tsx`.
- [ ] **Step 2: Test.** `settings-shell.test.tsx` (`renderToStaticMarkup`): menu obsahuje přesně odkazy dnešního rozcestníku (výčet přepsat z `git show HEAD:…/settings/page.tsx`), aktivní položka má `aria-current="page"`.
- [ ] **Step 3:** → FAIL. **Step 4:** Implementovat a přestavět stránky. Převzetí stavu (`prevzeti`): náhled, součty a tlačítko „Provést“ beze změny chování a textů. Jen vzhled, primární akce je „Provést“.
- [ ] **Step 5:** vitest (včetně testů převzetí stavu a importu) → stejné výsledky; tsc.
- [ ] **Step 6:** Controller spustí `node ~/Desktop/IG/audit-majetek/skripty/overeni-na-kopii.mjs` v plném režimu nad novou kopií DB → všech 32 kontrol PASS. Tím se ověří, že převzetí stavu po redesignu funguje stejně.
- [ ] **Step 7: Commit** `feat(majetek): nastavení a import v novém vzhledu`.

### Task 16: Reporty a veřejný formulář požadavku

**Files:** Modify `reporty/page.tsx` (+ případný klient), `app/public/equipment-request/page.tsx` (obal `data-module="majetek"` + písma), `PublicEquipmentRequestForm.tsx`

- [ ] **Step 1:** Seznam akcí a dat. **Step 2:** Reporty podle artboardu Protokol (= Reporty): souhrnná čísla, tabulky se součty a Export CSV jako dnes. Veřejný formulář dostane téma a prvky sady, rozvržení zůstává. **Step 3:** vitest, tsc. **Step 4: Commit** `feat(majetek): reporty a veřejný formulář v novém vzhledu`.

**Konec vlny 3:**
- vitest, tsc, build;
- snímky všech vln znovu (úplná sada) ukázat Vojtovi;
- závěrečná kontrola celé větve.
