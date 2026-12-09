# Majetek — vlna 1: převzetí stavu majetku k 30. 9. 2026

Stav: návrh ke schválení (9. 12. 2026). Navazuje na inventuru v2 (`docs/MODUL_MAJETEK_INVENTURA.md`).

## Proč

Od 1. 10. 2026 je modul Majetek **jedinou evidencí drobného majetku**; účetní systém ho už nevede. Data v aplikaci ale nejsou aktuální:

- položky vyřazené k 30. 9. 2026 (schválený protokol o vyřazení) jsou v aplikaci stále aktivní,
- skoro žádná položka nemá pořizovací cenu, datum zařazení ani středisko,
- výsledky fyzické inventury z 10/2026 (přesuny, první skutečné umístění, opravy počtu kusů, nové nálezy) nejsou v aplikaci,
- několik nákupů z 6–9/2026 a zařazení z 11/2026 v aplikaci chybí,
- číselná řada inventárních čísel není nastavená a účetní systém už použil čísla, která by aplikace přidělila znovu.

Účtárna mezitím eviduje nové nákupy mimo aplikaci a doplní je zpětně. Další řádná inventura je k 30. 9. 2027. Cílem vlny 1 je, aby aplikace držela **správný stav k 30. 9. 2026 plus známé pohyby po něm**, ověřený součty proti účetní evidenci.

## Cíle

1. Aplikace eviduje pro každou položku: pořizovací cenu, **datum zařazení**, **středisko** (číselník ABRA Gen) a **účet** (u drobného majetku 501700).
2. Položky ze schváleného protokolu jsou vyřazené k 30. 9. 2026 s důvodem a odkazem na protokol.
3. Jednoznačné výsledky inventury 10/2026 jsou převzaté automaticky (rozhodnutí 9. 12.): přesuny, první umístění, opravy počtu kusů. Každá změna je dohledatelná v historii položky s důvodem „Inventura k 30. 9. 2026“.
4. Chybějící položky (nákupy, nálezy z inventury, zařazení 11/2026) jsou založené; nálezy bez ceny čekají na zařazení účtárnou.
5. Nejednoznačné případy jsou v jednom seznamu k rozhodnutí správce majetku; nic nejednoznačného se neprovede samo.
6. Po převzetí platí kontrola: počet a součet pořizovacích cen aktivního drobného majetku = stav účetní evidence k 30. 9. 2026 + zařazení po 30. 9.; odepisovaný majetek zvlášť.
7. Číselná řada inventárních čísel začíná nad nejvyšším číslem použitým v účetní evidenci.

## Ne-cíle

- Fronta „Čeká na zařazení“ jako pracovní postup účtárny, měsíční report proti účtu 501700, reporty k datu (vlna 2). Vlna 1 zakládá jen data (sloupec datum zařazení), na kterých vlna 2 stojí.
- Redesign vzhledu (vlna 3), komise a návrh na vyřazení v aplikaci (vlna 4).
- Držitelé: pole „pracovník“ z účetní evidence je převážně útvar, ne osoba — nepřebírá se (jen do poznámky o původu). Držitelé dál přes Přípravu dat.
- Úpravy v ABRA Gen ani v archivu účetního systému.

## Anti-cíle (selhání, i kdyby to „fungovalo“)

- Přepsání hodnoty, kterou už někdo v aplikaci zadal (místnost, držitel, cena, poznámka). **Doplňuje se jen prázdné**; rozpor jde do seznamu k rozhodnutí.
- Změna, která nemá stopu v historii a auditu.
- Data o majetku, jména, ceny nebo zdrojové soubory v repozitáři (repo je veřejné).
- Datová oprava SSH skriptem nebo SQL přímo na serveru.

## Zdroje dat (mimo repozitář)

Uložené u správce majetku mimo repo; do repa se nedostávají ani jako testovací data (testy používají vymyšlené hodnoty).

| Zdroj | Obsah | Role |
|---|---|---|
| Export drobného majetku z účetního systému k 30. 9. 2026 | aktivní drobný majetek po vyřazení: cena, datum zařazení, středisko (staré kódy), místnost (kódy účetního systému) | **zdroj pravdy** o drobném majetku |
| Export odepisovaného majetku k 30. 9. 2026 | odepisovaný majetek (vede ho ABRA Gen) | cena a datum pro zobrazení a inventuru |
| Schválený protokol o vyřazení k 30. 9. 2026 | inventární čísla, důvod | vyřazení |
| Inventurní sešity 10/2026 (po osobách a skupinách) | místnosti, počty, nálezy, značky změn | přesuny, první umístění, kusy, nálezy |
| Podklad účtárny k zařazení 11/2026 | doklady, kusy, ceny | nové položky |
| Převodník středisek starý → ABRA Gen | dvojice kódů | středisko |

## Přístupy

| | Přístup | Proč ano / ne |
|---|---|---|
| **A (zvoleno)** | **Normalizovaný balíček + import v aplikaci.** Zdroje se lokálně (mimo repo) spojí do jednoho sešitu „Převzetí stavu“ s pevnými sloupci a akcemi. Aplikace má obecný import „Převzetí stavu“: náhled proti **živé** databázi → provedení vybraných řádků. | Odpovídá pravidlu modulu (datové opravy náhled → provedení, lokálně → test → produkce). Náhled se počítá proti skutečnému stavu na serveru, takže ruční změny od posledního dumpu se nepřepíšou. Správce vidí každý řádek před provedením. Sešit si správce může prohlédnout v Excelu. |
| B | Aplikace by parsovala všechny zdroje přímo (exporty, protokol, 17 sešitů s barvami) | Jednorázová složitá logika v produkčním kódu, která už nikdy nepoběží. |
| C | Skript / SQL na serveru | Zakázáno pravidly modulu; bez náhledu a bez auditu. |

## Návrh

### 1. Schéma (sdílený `prisma/schema.prisma` — schváleno správcem majetku 9. 12.)

Nové sloupce `equipment_items` (idempotentní migrace podle vzoru `*_equipment_label_printing`, přidat na konec `SQL_PATHS`):

| Sloupec | Typ | Význam |
|---|---|---|
| `in_service_date` | `DATE NULL` | datum zařazení do evidence (účetní); `NULL` = položka čeká na zařazení účtárnou |
| `cost_center` | `VARCHAR(10) NULL` | středisko, kód z číselníku ABRA Gen |
| `gl_account` | `VARCHAR(10) NULL` | účet (drobný majetek 501700) |
| `disposal_document` | `VARCHAR(255) NULL` | doklad k vyřazení (např. název protokolu) |
| `origin_note` | `TEXT NULL` | původ záznamu: hodnoty z účetního systému, které aplikace nepřebírá (původní místnost, pracovník, středisko), a odkaz na inventuru; jen ke čtení |

`purchase_date` zůstává datem pořízení z dokladu. Číselník středisek je konstanta v `lib/equipment/cost-centers.ts` (kód + název podle ABRA Gen); převodník starých kódů je tamtéž jako čistá funkce. Pole se zobrazí v detailu položky a v úpravě (jen správa evidence); validace kódu proti číselníku.

### 2. Balíček „Převzetí stavu“ (sešit, jeden list `Převzetí`)

Jeden řádek = jedna akce nad jednou položkou. Sloupce: `Akce`, `Zdroj`, `Inv. číslo`, `Název`, `Skupina`, `Ks`, `Původní ks` (u opravy kusů), `Pořizovací cena (Kč/ks bez DPH)`, `Datum pořízení`, `Datum zařazení`, `Středisko`, `Účet`, `Kód místnosti` (kód aplikace), `Doklad`, `Dodavatel`, `Důvod`, `Datum`, `Poznámka`.

Akce:

| Akce | Co udělá | Podmínka |
|---|---|---|
| `doplnit` | doplní cenu, data, středisko, účet do prázdných polí | položka existuje; neprázdné pole s jinou hodnotou = konflikt |
| `umistit` | první umístění (položka bez místnosti) — cesta Přípravy dat, historie `source: "import"` | položka nemá místnost, kód místnosti existuje |
| `presunout` | přesun položky s místností přes `transferEquipmentToRoom`, bez notifikací, důvod v historii | položka má jinou místnost, cílová existuje |
| `kusy` | oprava `quantity` | položka existuje |
| `vyradit` | stav vyřazeno, `disposed_at` = Datum, `disposal_reason`, `disposal_document` | položka aktivní |
| `zalozit` | nová položka: s inventárním číslem (ruční číslo pod startem řady) nebo bez → číslo z řady | inventární číslo neexistuje |
| `rozhodnout` | nic neprovede; řádek se jen zobrazí v seznamu k rozhodnutí | — |

Balíček sestaví lokální příprava (mimo repo, u zdrojových dat) podle pravidel:

- **Vyřazení:** všechna inventární čísla ze schváleného protokolu, datum 30. 9. 2026, důvod z protokolu.
- **Doplnění:** drobný majetek z exportu (cena, datum zařazení, středisko převedené na ABRA Gen — staré 140 i 130 → 1010, ostatní podle převodníku; účet 501700); odepisovaný z exportu odepisovaného majetku (bez účtu).
- **Místnosti z inventury:** platí **kód místnosti** (ne název); kód účetního systému se převede na kód aplikace přes shodu názvu místnosti (bez diakritiky, i aliasy „Také:“). Změna místnosti označená v sešitu → `presunout`, položka bez místnosti → `umistit`. Nefyzické „místnosti“ (mobily, software, automobily, nezařazeno, Praha) se nepřebírají. Kód, který v aplikaci neexistuje → `rozhodnout`.
- **Kusy:** označené opravy počtu kusů → `kusy`.
- **Nálezy:** řádky bez inventárního čísla → `zalozit` bez ceny a bez data zařazení (čekají na účtárnu).
- **Chybějící v aplikaci:** položky exportu, které v aplikaci nejsou → `zalozit` s jejich číslem a cenou; zařazení 11/2026 z podkladu účtárny → `zalozit` (cena za kus rozpočítaná podle dokladu, středisko, doklad).
- **K rozhodnutí:** položka označená k vyřazení mimo schválený protokol, neexistující kód místnosti, podezřelá čísla (duplicita, překlep, devítimístný čárový kód), poznámky „není moje / jiná skupina“, položky v aplikaci bez protějšku v evidenci.

### 3. Import v aplikaci (Nastavení → Převzetí stavu, jen `canAdministerEquipment`)

Vzor: Ceny z ABRA Gen a Příprava dat.

- **Nahrání → náhled.** Server sešit načte (`usedRange`, limit řádků), každý řádek ověří proti živé DB a zařadí: *provede se* / *beze změny* (už hotovo — import je opakovatelný) / *konflikt* (neprázdná jiná hodnota, položka mezitím vyřazená, neexistující místnost…) / *k rozhodnutí*. Náhled ukáže počty po akcích, seznam konfliktů a seznam k rozhodnutí, a **kontrolní součty**: počet a součet cen aktivního drobného majetku po provedení vs. součet v balíčku.
- **Provedení vybraných akcí.** Klient pošle jen výběr (typy akcí / řádky); server plán přepočítá ze souboru (klientovi nevěří) a provede jen řádky, které jsou *provede se* i v okamžiku zápisu (podmíněné zápisy, zámky jako Příprava dat). Po dávkách v transakcích; dávka projde celá, nebo nic. Souhrnný audit `item_baseline_import` + audit/historie na položce.
- Během aktivní inventarizace 409 (stejně jako Příprava dat).
- Výsledek: počty provedeno / přeskočeno / konflikt a ke stažení seznam řádků, které se neprovedly (Excel).

### 4. Číselná řada

Před založením nových položek správce nastaví start řady nad nejvyšším číslem drobného majetku použitým v účetní evidenci (stávající nastavení řady). Import řádek `zalozit` bez čísla odmítne, dokud řada není nastavená. Nápověda u nastavení řady přestane tvrdit „poslední číslo v ABRA Gen + 1“ (Gen drobný majetek nevede) — nově „nejvyšší použité číslo drobného majetku + 1“.

### 5. Postup nasazení

1. Lokálně na kopii DB: migrace, import balíčku, kontrolní součty, kontrola vzorku položek.
2. Test server: záloha, nasazení, migrace (`npm run db:equipment-migrate`), import, kontrola.
3. Produkce: `mysqldump`, nasazení s vědomím Michala, migrace, nastavení řady, import, kontrolní součty, předání seznamu k rozhodnutí správci majetku.

### 6. Upřesnění pro stavbu (po kontrole návrhu)

- **Příprava balíčku je součást vlny 1**, ale **mimo repozitář** (skript u zdrojových dat správce majetku, ověřený na skutečných datech lokálně). Do repa jde jen import a jeho testy s vymyšlenými daty. *(rozhodnutí Claude)*
- **Klíč pro opakované spuštění:** každý řádek balíčku má ve sloupci `Zdroj` stabilní identifikátor (např. `inventura-2026:<sešit>:<řádek>`, `zarazeni-2026-11:<doklad>:<kus>`). Položka založená importem ho nese v `origin_note` na prvním řádku ve tvaru `[import:<Zdroj>]`; náhled podle něj pozná „beze změny“. Žádný další sloupec. *(rozhodnutí Claude)*
- **Mapování sloupců:** `Doklad` → `invoice_number` u `zalozit`, → `disposal_document` u `vyradit`. `origin_note` skládá balíček (sloupec `Poznámka` = text původu); importem se jen zapisuje do prázdného pole, neprázdné = beze změny / konflikt. *(rozhodnutí Claude)*
- **Částečné vyřazení se nedělá:** ve schváleném protokolu se počet kusů u všech položek shoduje s evidencí — `vyradit` vždy celou položku; neshoda počtu = konflikt. *(ověřeno na datech)*
- **Vyřazení položky s aktivním přiřazením / v servisu:** konflikt k rozhodnutí, import přiřazení sám neuzavírá. *(rozhodnutí Claude)*
- **Datum v historii:** `presunout`, `umistit` a `vyradit` nesou datum ze sloupce `Datum` (inventura a vyřazení = 30. 9. 2026), ne čas spuštění importu — reporty „stav k datu“ (vlna 2) pak ukážou umístění k rozvahovému dni správně. `transferEquipmentToRoom` dostane volitelné datum přesunu; čas zápisu je v auditu. *(rozhodnutí Claude)*
- **Drobný vs. odepisovaný:** drobný = `gl_account = '501700'` (nastaví import z exportu drobného majetku i zařazení); odepisovaný nemá účet. *(rozhodnutí Claude)*
- **Kontrolní součty:** hodnota položky = cena za kus × `quantity`; referenční součet a počet počítá import ze sloupců balíčku (řádky drobného majetku z účetní evidence + zařazení po 30. 9.); nálezy bez ceny se nepočítají a ukážou se zvlášť počtem; rozdíl daný opravami kusů z inventury se ukáže jako samostatný řádek „rozdíl z inventury“. *(rozhodnutí Claude)*
- **Ocenění položek s více kusy (rozhodnutí správce majetku 9. 12., varianta A):** účetní karta nese celkovou cenu; import uloží **cenu za kus = cena karty / počet kusů podle evidence před inventurou**. Oprava kusů z inventury cenu za kus nemění — hodnota položky se změní s počtem (přebytek / manko oceněné cenou za kus) a v kontrolních součtech je to řádek „rozdíl z inventury“. Balíček proto nese u `doplnit` už cenu za kus a u `kusy` původní i nový počet.
- **Číselník středisek v kódu:** kódy a názvy středisek nejsou osobní ani citlivé údaje → konstanta v repu. Převodník: 80→1040, 90→1050, 100→1012, 110→1030, 120→1011, 130→1010, 140→1010; 0 a neznámé → prázdné + k rozhodnutí. *(rozhodnutí Claude, 140 rozhodl správce majetku)*

## Co zůstává na implementaci

- Přesný tvar náhledu a dávkování (velikost dávky), texty v UI.
- Formát souboru s neprovedenými řádky.
- Názvy středisek v číselníku (podle ABRA Gen).

## Navazující vlny (jen rámec)

- **Vlna 2 — zařazování a reporty:** fronta „Čeká na zařazení“ (účtárna založí z dokladu, odpovědná osoba doplní místnost/držitele a štítek), import měsíčního zařazení ve stejném formátu jako balíček (`zalozit`), reporty: zařazení za měsíc proti účtu 501700, vyřazení za období, stav a pohyb k datu po skupinách a střediscích, majetek podle držitele.
- **Vlna 3 — redesign:** vlastní téma modulu (design systém Integraf), shadcn komponenty jako nové soubory, všechny obrazovky; vyžaduje změnu pravidla „UI“ v `lib/equipment/CLAUDE.md`.
- **Vlna 4 — komise a vyřazení:** komise s předsedou a členy, inventarizační zápis, návrh na vyřazení, schválení ředitelem, protokol, rozvahový den 30. 9.
