# Majetek — redesign vzhledu podle design systému Integraf

Stav: schváleno Vojtou 12. 12. 2026 (návrh i vzorové obrazovky na plátně „Majetek — návrh nového vzhledu“). Seznam zůstává bez sloupce Místnost jako dnes. Navazuje na vlnu 1 (převzetí stavu) a vlnu 2 (štítky, příprava dat, inventura v2).

## Proč

Vojta (CFO, zadavatel modulu) chce, aby Majetek byl hezký a přehledný. Dnešní vzhled:

- používá nativní prvky prohlížeče (výběry `<select>` v 19 souborech, kalendáře `type="date"`),
- působí „vygenerovaně“ a nemá firemní identitu.

Modul se má předělat **nezávisle na vzhledu zbytku IGIS**. Ostatní moduly (hlavně Michalovy: IML, makety, výkresy, projekty) zůstávají, jak jsou, a možná se přidají později.

Rozhodnutí 12. 12. 2026:

- předělat **celý modul najednou** (všech 30 stránek);
- ostré převzetí stavu v produkci počká, až bude redesign nasazený;
- postavit redesign cestou **téma modulu + sada prvků modulu + vzorové obrazovky + přestavba ve vlnách** (varianta A).

## Cíle

1. **Celý Majetek vypadá podle design systému Integraf:**
   - písma Raleway (nadpisy) a Lato (text, čísla s tabulkovými číslicemi);
   - plochy bílá / grafit, červená `#D00016` jen na jedné hlavní akci obrazovky, aktivní navigaci a vybrané záložce;
   - tenké linky místo stínů, rohy 4 px (pole, tlačítka) a 8 px (karty);
   - fokus jako 2px linka, není červený;
   - texty a čísla česky (`12 480 ks`, `18. 11. 2026`, `76 500,00 Kč`).
2. **V modulu nezůstane žádný nativní výběr ani kalendář.** Nahradí je vlastní výběr s vyhledáváním (jedno i více hodnot) a kalendář.
3. **Vzhled platí jen uvnitř Majetku.** Zbytek IGIS, sdílená sada `components/ui/` a `app/globals.css` se nemění.
4. **Chování se nemění.** Stejná data, oprávnění, API, akce, validace a texty chyb. Redesign mění jen to, jak obrazovky vypadají a jak jsou uspořádané.
5. **Vzhled schvaluje Vojta předem na 6 vzorových obrazovkách na plátně**, než se začne kódovat.

## Ne-cíle

- Jiné moduly IGIS, hlavní navigace aplikace (`components/layout/Sidebar.tsx`), přihlašovací stránka.
- Nové funkce. Pokud vzorová obrazovka na plátně ukazuje prvek, který dnes v modulu nemá funkci, v redesignu se nestaví. Na plátně je to například výběr sloupců tabulky, export, hromadné akce nad výběrem nebo `Ctrl K`. Takový prvek se buď vynechá, nebo se zapíše jako samostatný požadavek na později. Výjimka je jen to, co Vojta při schvalování vzorů výslovně řekne, že chce teď.
- Změny API, Prisma schématu, oprávnění (`lib/equipment/access.ts`) a logiky v `lib/equipment/**`.

## Anti-cíle (tohle by byl neúspěch, i kdyby to „fungovalo“)

- Jakákoli změna chování: jiná data, ztracená akce, jiné oprávnění, rozbitý tok (přiřazení, přesun, protokol, inventura, převzetí stavu).
- Vzhled Majetku „prosákne“ do jiných modulů (globální CSS, změna sdílených komponent).
- Terénní obrazovky ztratí vysoký kontrast. Jde o sken a o inventuru v místnosti na telefonu nebo tabletu. Pro ně platí rozhodnutí z 30. 9. 2026, **paleta B**:
  - modrá tlačítka `#0054B3`,
  - červená jen pro „Chybí“,
  - plné stavové štítky,
  - červený proužek značky v hlavičce.
- Build závislý na stahování písem z internetu (viz build 11. 12., kdy výpadek Google Fonts shodil build e-shopu).

## Omezení (z pravidel projektu)

- Pravidla modulu v `lib/equipment/CLAUDE.md` a `app/(dashboard)/equipment/CLAUDE.md`:
  - nezasahovat do `components/ui/`, `app/globals.css`, `components/layout/Sidebar.tsx`, `prisma/schema.prisma` ani do jiných modulů;
  - UI stavět z komponent modulu (`app/(dashboard)/equipment/**`, `_components/`), ne z `components/ui/`.
- Čtení přes server komponenty a přímé Prisma dotazy. Mutace přes `app/api/equipment/**` + `fetch()` + `router.refresh()`. Žádné Server Actions. Klient čte odpovědi přes `readApiResponse`.
- Stack:
  - Next.js 16.1 (App Router), Tailwind 4;
  - knihovny, které už jsou v `package.json`: `@radix-ui/react-popover`, `@radix-ui/react-select`, `@radix-ui/react-label`, `@radix-ui/react-switch`, `@radix-ui/react-tooltip`, `cmdk`, `react-day-picker` 9, `lucide-react`.
  - Nové závislosti jen s Vojtovým souhlasem.
- Aplikace běží hlavně na Windows (zkratky `metaKey||ctrlKey`, v UI se ukazuje „Ctrl+K“).
- Repozitář je veřejný. Žádná interní data do kódu ani dokumentace.
- Push dělá Vojta. Do `main` jen hotová vlna, s vědomím Michala.

## Varianty (zvažované)

| Varianta | Co | Proč ano / ne |
|---|---|---|
| **A — téma + sada prvků modulu + 6 vzorů + vlny** (zvolená) | Téma platné jen v Majetku, vlastní sada prvků v Integraf stylu, 6 vzorových obrazovek ke schválení, přestavba 30 stránek ve 3 vlnách | Nativní prvky zmizí všude naráz. Vzhled se schvaluje dřív, než se kóduje. Modul zůstane nezávislý. Po každé vlně je použitelný. |
| B — nejdřív navrhnout všech 30 obrazovek, pak kódovat | Plná kontrola nad každou obrazovkou předem | Asi týden navíc a řada stránek by vypadala skoro stejně |
| C — převzít shadcn pro celou aplikaci a obarvit | Nejrychlejší start | Změní vzhled Michalových modulů a porušuje pravidlo modulu |

Vojta zvolil A (12. 12. 2026).

## Návrh

### 1. Téma modulu

- `app/(dashboard)/equipment/layout.tsx` obalí obsah modulu prvkem s `data-module="majetek"`. Všechna pravidla tématu jsou omezená na tento selektor.
- Tokeny design systému Integraf se převezmou jako CSS proměnné:
  - plochy `surface` / `surface-raised` / `surface-sunken`;
  - text `ink` / `ink-muted`;
  - linky `line` / `line-strong`;
  - `primary` / `primary-text`;
  - stavy `success` / `warning` / `danger` / `info` a jejich `*-soft`;
  - `focus`;
  - mezery po 4 px a rohy 4 / 8 px.

  Zdroj: artefakt design systému „Integraf“ (`project/tokens.json`, `components/bundle.css`).
- Písma Raleway (700, 800) a Lato (400, 700, 900) jsou **uložená v repozitáři** a načtená přes `next/font/local`. Licence je OFL. Build tak nezávisí na Google Fonts.
- Terénní obrazovky dostanou variantu tématu podle palety B, např. `data-module-variant="teren"`.
- **Tmavý režim (rozhodnutí Vojty 12. 12. 2026): Majetek ho podporuje.**
  - Řídí se stejným přepínačem jako zbytek IGIS (`next-themes`, třída na `<html>`; výchozí podle systému).
  - Použijí se tmavé hodnoty tokenů z design systému Integraf.
  - **Terénní obrazovky (paleta B) zůstávají vždy světlé**, kvůli kontrastu na telefonu ve skladu a v hale.
  - Vzory na plátně ukážou i tmavou variantu. Vizuální ověření každé vlny obsahuje snímky ve světlém i tmavém režimu.

### 2. Sada prvků modulu

Nové soubory v `app/(dashboard)/equipment/_components/ui/` (název složky je na stavebníkovi). Každý prvek je v Integraf stylu a postavený na knihovnách, které už jsou v projektu:

- tlačítko (primární / sekundární / ghost / malé);
- pole a popisek s chybou u pole (napojené na stávající `field` z API);
- **výběr s vyhledáváním**, jedno i více hodnot, se skupinami (náhrada `<select>` a stávajícího `EquipmentFilterCombobox`);
- **kalendář / výběr data** v českém formátu, týden od pondělí;
- tabulka (hustá i normální, čísla vpravo s tabulkovými číslicemi);
- štítek stavu, filtrační chip, záložky a podnavigace, řádky údajů (KeyValue), karta, upozornění;
- dialog. Stávající `EquipmentDialog` se přestyluje, ne nahradí, pokud to jde bez změny chování.

Stávající komponenty modulu (`EquipmentModuleNav`, `EquipmentDialog`, `EquipmentTransferModal`, `LabelPrintDialog` …) se přestylují nebo přepojí na nové prvky. Jejich rozhraní pro stránky zůstává, kde to jde.

### 3. Navigace modulu

Plátno navrhuje horní navigaci **Evidence / Pohyby / Inventarizace / Reporty**, vpravo **Skenovat** a ikonu Nastavení, a pod ní podnavigaci sekce.

Návrh mapování dnešních odkazů (`EquipmentModuleNav`: Přehled, Přiřazení, Místnosti, Půdorys, Skenovat, Přesun, Inventura, Reporty + Nastavení):

| Sekce | Stránky |
|---|---|
| Evidence | Přehled, Místnosti, Půdorys, Přiřazení |
| Pohyby | Přesun, protokoly (předání, vrácení, přesun místnosti), požadavky |
| Inventura | Inventura (v2), Inventarizace |
| Reporty | Reporty |
| Skenovat (tlačítko) | Sken |
| Nastavení (ikona) | 10 stránek nastavení vč. Převzetí stavu, Import |

Odkazy, které dnes vidí jen správce (nastavení, import), zůstanou viditelné stejně jako dnes, podle `canAdmin` / `canManageRegister`. Konečné mapování schválí Vojta se vzory.

### 4. Šest vzorových obrazovek (schválení před kódem)

Na plátně „Majetek — návrh nového vzhledu“ už jsou tři vzory:

1. **seznam** (Přehled evidence),
2. **formulář** (přidání / úprava položky),
3. **inventarizace**.

Přibudou tři:

4. **detail položky**: hlavička, řádky údajů, historie, dokumenty a fotky, akce;
5. **stránka nastavení**: formulář nastavení / číselník;
6. **protokol nebo report**: tabulka se součty a tisk.

Kromě toho jedna ukázka terénní obrazovky v paletě B (sken).

Každá z 30 stránek se přiřadí k jednomu vzoru. Přiřazení je seznam v plánu. Kódovat se začne, až Vojta vzory schválí.

### 5. Přestavba ve třech vlnách

| Vlna | Stránky |
|---|---|
| 0 | téma, písma, sada prvků, navigace modulu (bez přestavby stránek; nativní prvky už ale zmizí všude, kde se nahradí sadou) |
| 1 — denní práce | Přehled, detail `[id]`, přidat `add`, upravit `[id]/edit`, Místnosti + detail místnosti, Půdorys `plan` |
| 2 — pohyby a inventura | Přiřazení, Přesun, protokoly (3), Inventura + detail, Inventarizace + detail, Sken (paleta B), požadavky |
| 3 — správa | 10× Nastavení (vč. Převzetí stavu, Import, Ceny, Štítky, Příprava dat, Přístupy), Reporty, veřejná stránka požadavku `app/public/equipment-request` (jen téma, je mimo layout modulu) |

Každá vlna končí:

- testy (`vitest`), `tsc` a `build` bez chyb;
- vizuálním ověřením na lokální kopii DB: snímky obrazovek všech stránek vlny pro Vojtu, Windows šířky 1366 a 1920 px a pro terénní obrazovky i šířka telefonu;
- nezávislou kontrolou kódu.

Každá vlna je samostatně nasaditelná.

### 6. Ověření, že se chování nezměnilo

- Stávající testy modulu musí projít beze změny očekávání. Upravit se smí jen selektory, které se váží na vzhled.
- Pro každou stránku se před přestavbou a po ní ověří stejné akce a stejná data na stejné kopii DB.
- Ruční průchod klíčových toků po každé vlně: přiřazení, přesun s protokolem, inventura, převzetí stavu (náhled).

## Upřesnění po kontrole návrhu (12. 12. 2026)

Tato rozhodnutí udělal Claude. Vojta je při schvalování může změnit.

- **Terénní obrazovky (paleta B):**
  - celé stránky Sken (`scan`), Přesun (`presun`) a stránka po naskenování QR štítku `/q/[code]` (`app/(dashboard)/q/[code]`, mimo layout modulu, téma se tam zapne samostatně);
  - na stránce inventury `inventura/[id]` jen terénní panely (`InventoryFieldClient`, `RoomsPanel`); kancelářská část (rozdíly, dokument, revize, odevzdání) má běžné téma;
  - variantu se přepíná na úrovni stránky nebo panelu.

  Snímky na šířce telefonu se dělají právě pro tyto obrazovky. Ukázky v paletě B na plátně budou dvě: sken a terénní panel inventury.
- **Výběr více hodnot se nestaví.** V modulu dnes žádný vícehodnotový filtr není a zavedení by změnilo URL parametry i dotazy, tedy chování. Výběr s vyhledáváním je jen pro jednu hodnotu. Filtrační chipy z plátna zobrazují stávající jednohodnotové filtry.
- **Vytištěné protokoly (předání, vrácení, přesun místnosti) se nemění.** Jde o podepisovaný doklad, který vědomě kopíruje původní protokoly; `protokol/protocol-print.css` zůstává. Přestyluje se jen obrazovka kolem nich (`ProtocolPrintBar`). Nový vzhled tištěných dokladů by byl samostatný požadavek. Totéž platí pro tisk štítků.
- **Větev a vydání:**
  - redesign se staví na `feat/majetek`, nad vlnou 2 a inventurou v2, které ještě nejsou v `main`;
  - všechny vlny redesignu (0–3) se vydají do `main` **najednou**, spolu s dosud nevydanou prací (vlna 1 převzetí stavu, vlna 2, inventura v2);
  - teprve potom proběhne ostré převzetí stavu.

  Smíšený vzhled se tedy v produkci nikdy neobjeví. „Samostatně nasaditelná vlna“ znamená, že po každé vlně je modul na lokální / testovací kopii plně funkční a ověřitelný, ne že jde každá vlna zvlášť do produkce.
- **Navigace, doplnění mapování:**
  - **Skladem** (`/equipment?scope=all&no_holder=1`, jen správci) je položka podnavigace Evidence, stejně jako na plátně.
  - **Požadavky** zůstávají záložkou na stránce Přehled (stejná URL i záložky). Z navigace Pohyby na ně vede jen odkaz.
  - Sekce se jmenuje **Inventura** a obsahuje Inventuru (vidí všichni) a Inventarizaci (jen `canManageRegister`, jako dnes).
  - Viditelnost každého odkazu zůstává podle dnešních podmínek. Žádný dnešní odkaz nezmizí. Plán obsahuje kontrolní seznam „dnešní odkaz → nové místo“.
- **Rozsah stránek je 31:**
  - 29 stránek pod `app/(dashboard)/equipment/` (včetně skrytého Fondu QR `settings/qr-pool` a Importu `import`, obojí ve vlně 3);
  - `/q/[code]` (vlna 2, paleta B);
  - veřejná stránka požadavku `app/public/equipment-request` (vlna 3, jen téma).

## Co je na stavebníkovi

- Technické provedení tématu (CSS proměnné v souboru modulu nebo Tailwind 4 `@theme` omezené na modul), pokud splní cíl 3.
- Vnitřní stavba prvků sady, pojmenování souborů a složek.
- Pořadí stránek uvnitř vlny.
- Jak přesně zarovnat stávající komponenty modulu se sadou (přestylovat vs. nahradit), pokud se nemění chování.

## Otevřené (rozhodne Vojta)

- Schválení 6 vzorových obrazovek a mapování navigace (bod 3 a 4).
- Prvky z plátna bez dnešní funkce (export, sloupce, hromadné akce, `Ctrl K`): vynechat, nebo některé chtít teď.
