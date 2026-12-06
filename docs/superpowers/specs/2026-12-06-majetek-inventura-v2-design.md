# Majetek — Inventura v2 (vlna 3): návrh

Stav: návrh ke schválení · 6. 12. 2026 · větev `feat/majetek`

## Záměr

Aplikace je od 1. 10. 2026 hlavní evidencí drobného (neodepisovaného) majetku. Inventura drobného majetku
k 31. 12. 2026 proběhne přímo v aplikaci a jejím výsledkem je **průkazný inventurní soupis podle § 30 zákona
o účetnictví** (okamžik zahájení a ukončení, odpovědné osoby, způsob zjištění, ocenění, rozdíly, podpisy),
který už nejde zpětně změnit.

**Kdo inventuru dělá (rozhodnutí):** vždy **zodpovědná osoba za skupinu majetku** a prochází **celou firmu**
(všechny místnosti, kde je majetek její skupiny). Inventura se tedy dělí **podle skupin, ne podle místností**.
Správce majetku (osoba odpovědná za provedení inventarizace) inventarizaci zakládá, sleduje a schvaluje.

## Cíle

1. Správce založí jednu **inventarizaci** (např. „Inventarizace 2026“, k datu 31. 12. 2026) a aplikace pro každou
   aktivní skupinu založí **inventuru skupiny** přidělenou jejímu zodpovědnému.
2. Zodpovědný na mobilu: **sken QR místnosti → vidí, co z jeho skupiny tu má být (s fotkami) → skenuje položky →
   opětovný sken místnosti ji uzavře a ukáže, co chybí.**
3. Položky nalezené jinde, bez místnosti, počítané po kusech a skupiny bez štítků (auta, budovy, software) mají
   každá svůj jasný postup.
4. Rozdíly se před odevzdáním vysvětlí; zodpovědný inventuru **odevzdá**, správce ji **schválí** a tím se uzamkne.
5. Výstupy **Inventurní soupis** a **Protokol inventarizačních rozdílů** v PDF (k tisku a podpisu) a XLSX —
   za skupinu i souhrnně za celou inventarizaci.
6. Soupis nese **ocenění** (pořizovací cena bez DPH); chybějící ceny se doplní importem z evidence drobného
   majetku v ABRA Gen.

## Mimo rozsah (vlna 4 a dál)

Vyřazení majetku jako workflow s protokolem (tady jen příznak „navrhnout k vyřazení“) · role inventurník /
zástupce zodpovědného · interaktivní plánek v inventuře · práce offline · napojení na ABRA Gen přes API ·
odložené drobnosti souběhu z ledgeru vlny 1 (vlna 4).

## Čemu se vyhnout (anti-cíle)

- Soupis, který jde po schválení změnit — nebo který se mění se změnami položek po uzamčení.
- Sken, který potichu přepíše evidenci (místnost položky). Změna místnosti jen vědomě, s auditem.
- Hromadné e-maily — notifikace jen správci při odevzdání a zodpovědnému při vrácení.
- Úprava sdílených souborů aplikace (menu, `lib/auth-utils.ts`, layout) — patří Michalovi.

## Jak to funguje dnes (výchozí stav)

- `equipment_inventories` umí rozsah `all` / `room` / `category`; `equipment_inventory_lines` ukládá očekávanou
  místnost, kdo a kdy skenoval, stav `missing` / `found` / `unexpected` (jiná místnost) / `extra` (mimo seznam);
  pravidla v `lib/equipment/inventory-rules.ts` (`nextInventoryLineStatus`, `summarizeInventoryLines`).
- Zodpovědný za skupinu už smí číst a zapisovat do své skupiny (`lib/equipment/access.ts`) — sken projde.
- Menu Majetku se ale řídí jen oprávněním modulu, zodpovědný bez něj modul nevidí.
- Uzavření je jen změna stavu; žádný výstup, ocenění, schválení ani snímek. QR místnosti inventura odmítá.
- Data (kopie testu): místnost má 12 z 1 031 položek, cenu 7 z 1 031; skupiny Stroje a Nářadí nemají zodpovědného.
- PDF umíme přes `pdf-lib` (štítky, `lib/equipment/label-pdf.ts`), Excel přes `xlsx`.

## Zvažované přístupy

| | Přístup | Pro | Proti |
|---|---|---|---|
| **A ✅** | **Rozšířit stávající inventuru skupiny** (`scope_type = category`) o inventarizaci nad ní, relace místností, odevzdání/schválení, snímek a soupis | staví na existujícím skeneru, oprávněních a řádcích; nejmenší riziko do 31. 12. | rozšíření tabulek inventury |
| B | Inventura po místnostech | odpovídá původní vizi skenu místností | odporuje rozhodnutí „zodpovědný za skupinu po celé firmě“; oprávnění by se křížila |
| C | Aplikace jen sbírá skeny, soupis v Excelu ručně | nejméně kódu | soupis není průkazný (ruční přepis, bez uzamčení) — nesplní cíl |

**Zvolen A** (rozhodnutí správce: inventuru dělá zodpovědný za skupinu; přístup volí vývoj).

## Návrh

### 1. Inventarizace a inventury skupin

- Nová tabulka **`equipment_inventory_campaigns`**: název, **k datu** (`as_of_date`), stav `draft` → `active` →
  `closed`, osoba odpovědná za provedení inventarizace, zahájeno/ukončeno, poznámka.
- Při spuštění inventarizace se pro každou **aktivní skupinu s aspoň jednou položkou** založí inventura skupiny
  (`equipment_inventories` + `campaign_id`, `assigned_user_id` = zodpovědný v tu chvíli, `method`):
  - `scan` — skupina s `label_required = true` (fyzicky skenem),
  - `document` — skupina s `label_required = false` (auta, budovy, software: ověření dokladem).
- Skupina bez zodpovědného spuštění **zablokuje** s výpisem, komu chybí zodpovědný (Stroje, Nářadí).
- Při založení se do řádků uloží **očekávaný stav** (místnost, množství) — tím je doloženo, s čím se porovnávalo.
- Inventarizaci zakládá, spouští, schvaluje a uzavírá jen **správa evidence** (`canManageRegister`).

### 2. Terén: inventura skupiny na mobilu

Obrazovka „Moje inventura“ (zodpovědný vidí jen své skupiny; správa vidí všechny):

```
Inventura: Kancelářská technika (Inventarizace 2026)
Nalezeno 212 / 240 · zbývá 28 · místností 14/19
[ Skenovat ]
Místnosti:  Kancelář 12 ✓  ·  Sklad B (3 zbývá)  ·  …  ·  Bez místnosti (9)
```

- **Sken QR místnosti** otevře relaci místnosti (`equipment_inventory_room_sessions`): seznam položek skupiny,
  které tu mají být, s fotkou, inventárním číslem a stavem.
- **Sken položky** v otevřené místnosti:
  - položka tu má být → **nalezeno** (zelená, zvuk/vibrace, počitadlo),
  - položka skupiny, ale evidovaná jinde → **nalezeno jinde** (stávající stav `unexpected`); zapíše se zjištěná
    místnost (`found_room_id`), evidence se nemění — případný přesun až v rozdílech, stávajícím přesunem s protokolem,
  - položka **bez místnosti** → **nalezeno** + nabídka „Zapsat místnost“: **první zařazení** do místnosti zjištěné
    inventurou, s historií `source: "inventory"` bez protokolu — **nová výjimka** z pravidla „místnost mění jen přesun“
    (obdoba Přípravy dat, ke schválení),
  - položka **jiné skupiny** → jen informace „patří do skupiny X (zodpovědný Y)“, nic se nezapisuje,
  - opakovaný sken → beze změny („už nalezeno“).
- **Počítané položky** (`quantity > 1`): po skenu se zadá zjištěný počet (`counted_qty`).
- **Položka bez štítku**: najít v seznamu a označit „nalezeno ručně“ (způsob zjištění se ukládá).
- **Opětovný sken QR místnosti** (nebo tlačítko „Hotovo v místnosti“) relaci uzavře a ukáže souhrn: nalezeno /
  chybí (s fotkami chybějících). Místnost jde znovu otevřít, dokud inventura není odevzdaná.
- **Skupina „dokladem“**: bez skenování; u každé položky (nebo hromadně) „Ověřeno dokladem“ + poznámka (číslo dokladu).

### 3. Rozdíly, odevzdání, schválení

- **Rozdíly** = chybí, nalezeno jinde, jiný počet. U každého rozdílu **vysvětlení** (povinné u chybějících)
  a volitelně příznak „navrhnout k vyřazení“ (zpracuje vlna 4) nebo „přesunout do zjištěné místnosti“
  (stávající přesun s protokolem).
- **Odevzdat** (zodpovědný, s potvrzením a souhrnem) → stav `submitted`, skenovat už nejde; správce dostane notifikaci.
- **Vrátit k doplnění** (správa) → zpět `in_progress` s komentářem.
- **Schválit** (správa) → stav `approved`: do řádků se **zmrazí snímek** (název, inventární a výrobní číslo,
  skupina, očekávaná a zjištěná místnost, množství, **ocenění**, stav, kdo/kdy zjistil, vysvětlení).
  Po schválení nejde nic měnit; soupis se tiskne **jen ze snímku**.
- Inventarizaci jde **uzavřít**, až jsou schválené všechny inventury skupin.
- Každý krok je v auditu. Položku s řádkem inventury smazat nejde (pojistka z vlny 1 platí dál).

### 4. Soupis a protokol rozdílů (PDF + XLSX)

- **Inventurní soupis** za skupinu i souhrnný za inventarizaci:
  - hlavička: účetní jednotka, inventarizace a **k datu**, skupina, **okamžik zahájení a ukončení**,
    **způsob zjištění** (fyzicky skenem / dokladem), **osoba odpovědná za zjištění skutečného stavu** (zodpovědný)
    a **osoba odpovědná za provedení inventarizace** (správce);
  - řádky: inv. číslo, název, výrobní číslo, místnost (evidovaná / zjištěná), množství (evidované / zjištěné),
    ocenění, stav, kdo a kdy zjistil;
  - součty: počet položek, ocenění celkem, počet bez ocenění;
  - **podpisové bloky** s datem pro obě osoby.
- **Protokol inventarizačních rozdílů**: jen rozdíly s vysvětlením a oceněním rozdílu.
- PDF přes `pdf-lib` (stejné písmo s diakritikou jako štítky), XLSX přes `xlsx`.
- Podpis: PDF se vytiskne a **podepíše rukou**; v aplikaci se eviduje, kdo a kdy odevzdal a schválil.
  Před schválením jde stáhnout **náhled** s vodoznakem „NÁHLED — neschváleno“.

### 5. Ocenění — import cen z ABRA Gen

- Import z exportu evidence drobného majetku v ABRA Gen (Excel): párování podle **inventárního čísla**,
  doplní pořizovací cenu (bez DPH) a datum pořízení. Náhled před uložením (spárováno / nespárováno / konflikt
  s jinou cenou), přepis existující ceny jen vědomě, audit.
- Soupis ukáže položky bez ocenění zvlášť, aby bylo vidět, co chybí.

### 6. Nastavení bez programování (správce)

- Zodpovědným za skupiny dát v uživatelích **Majetek: Čtení** (vidí modul v menu; zapisují jen do svých skupin) —
  tím se vyhneme zásahu do sdíleného menu.
- Určit zodpovědné pro Stroje a Nářadí.
- Před inventurou: zařadit položky do místností (plánovač z vlny 2), vytisknout a nalepit štítky. Příprava dat
  během probíhající inventury vrací 409, takže musí být hotová **před spuštěním** inventarizace.

## Datové změny

Nové: `equipment_inventory_campaigns`, `equipment_inventory_room_sessions`.
`equipment_inventories` + `campaign_id`, `assigned_user_id`, `method`, `submitted_at/by`, `approved_at/by`,
`returned_note`; stavy `in_progress` → `submitted` → `approved` (stávající `completed` zůstává pro staré inventury).
`equipment_inventory_lines` + `expected_qty`, `counted_qty`, `found_room_id`, `found_method`
(`scan` / `manual` / `document`), `explanation`, `proposed_action`, snímkové sloupce vyplněné při schválení.
Migrace jako idempotentní SQL (vzor `*_equipment_label_printing`), přidaná do `SQL_PATHS` ve
`scripts/run-equipment-migrations.mjs` — na serveru ji spustí deploy skript.

**Sdílený soubor:** nové tabulky a sloupce vyžadují úpravu `prisma/schema.prisma` (sdílený s Michalem; pravidlo
modulu: nejdřív souhlas Vojty). Změny jsou jen přidání modelů `equipment_*` a sloupců v nich, nic v cizích modelech
kromě zpětných relací v `users` / `equipment_rooms`, které Prisma u nových vazeb vyžaduje. Schválením návrhu se
schvaluje i tato úprava.

## Na úvaze vývoje

Rozložení obrazovek a komponent (podle stávajícího skeneru a paleta B pro terén), přesné názvy sloupců, tvar API,
rozdělení do commitů a testy. Pravidla modulu v `lib/equipment/CLAUDE.md` platí (oprávnění přes `access.ts`,
REST routes, žádné Server Actions).

## Pořadí dodání

1. Datový model + inventarizace a inventury skupin (založení, spuštění, přehled pro správce).
2. Terén: relace místností, stavy skenu, počítané položky, ruční nález, skupiny „dokladem“.
3. Rozdíly, odevzdání, vrácení, schválení se snímkem.
4. Soupis a protokol rozdílů (PDF + XLSX).
5. Import cen z ABRA Gen.

Odhad: zhruba 8–10 pracovních dní vývoje; po krocích 1–3 je možné spustit zkušební inventuru na testu.
