# Majetek – převzetí stavu majetku

Návod pro správce majetku: jak do modulu **Majetek** převzít stav majetku k rozvahovému dni z účetní evidence
a z výsledků inventury (ceny, data zařazení, střediska, vyřazení, umístění, opravy kusů a chybějící položky).
Převzetí se dělá v aplikaci jako **náhled → provedení vybraných**, nikdy skriptem nebo SQL na serveru.

Technická pravidla jsou v `lib/equipment/CLAUDE.md` (sekce Převzetí stavu), návrh v
`docs/superpowers/specs/2026-12-09-majetek-vlna1-prevzeti-stavu-design.md`.

> **Repozitář je veřejný.** Balíček ani zdrojové soubory (exporty, inventurní sešity, protokol) do repozitáře nikdy
> nepatří — ani jako příklad. Drží je správce majetku u sebe.

## Kdo to dělá

Jen **správce modulu** (oprávnění Majetek Admin): Nastavení → **Převzetí stavu**. Ostatní stránku nevidí a API jim
vrátí „Nemáte oprávnění“.

## Co je balíček

Balíček je sešit Excel (`.xlsx`, nejvýš 10 MB) s listem **`Převzetí`** (když list chybí, čte se první list).
Hlavička musí být v prvních 10 řádcích, nad ní smí být titulek. **Jeden řádek = jedna akce nad jednou položkou.**

### Akce

| Akce | Co udělá | Kdy se provede |
|---|---|---|
| `doplnit` | doplní pořizovací cenu, datum pořízení, datum zařazení, středisko, účet a poznámku o původu | jen do **prázdných** polí položky |
| `umistit` | první umístění položky do místnosti (historie „Z původní evidence“, bez protokolu) | položka zatím nemá místnost |
| `presunout` | přesun do jiné místnosti s protokolem přesunu | položka má jinou místnost (bez místnosti = první umístění) |
| `kusy` | oprava počtu kusů z inventury | počet v aplikaci = `Původní ks` |
| `vyradit` | vyřazení celé položky k datu, s důvodem a dokladem | položka je aktivní, nepřiřazená, není v servisu |
| `zalozit` | založí novou položku (s inventárním číslem z balíčku, nebo bez něj → číslo z číselné řady) | inventární číslo v aplikaci ještě není |
| `rozhodnout` | nic — řádek se jen ukáže v seznamu **K rozhodnutí** | nikdy |

Velikost písmen a diakritika v názvu akce nevadí.

### Sloupce

| Sloupec | Povinný | K čemu |
|---|---|---|
| `Akce` | vždy | jedna z akcí výše |
| `Zdroj` | vždy, v souboru **unikátní** | stabilní označení řádku, např. `inventura-2026:<sešit>:<řádek>`; podle něj aplikace pozná, co už bylo založeno |
| `Inv. číslo` | vždy kromě `zalozit` a `rozhodnout` | párování s položkou v aplikaci |
| `Název` | u `zalozit` | název nové položky |
| `Skupina` | u `zalozit` | název existující **aktivní** skupiny majetku |
| `Ks` | u `kusy` (nový počet) | u `zalozit` počet kusů (výchozí 1); u `vyradit` kontrola, že se vyřazuje celá položka; u `doplnit` pro kontrolní součty |
| `Původní ks` | u `kusy` | počet před inventurou |
| `Pořizovací cena (Kč/ks bez DPH)` | — | **cena za kus**; u položky s více kusy už rozpočítaná |
| `Datum pořízení` | — | datum z dokladu |
| `Datum zařazení` | — | datum zařazení do evidence; prázdné = položka čeká na zařazení účtárnou |
| `Středisko` | — | **kód střediska z číselníku ABRA Gen** (staré kódy převeďte už při přípravě balíčku) |
| `Účet` | — | u drobného majetku `501700`; odepisovaný majetek účet nemá |
| `Kód místnosti` | u `umistit`, `presunout` | **kód** místnosti v aplikaci (ne název) |
| `Doklad` | — | u `zalozit` číslo dokladu (faktury), u `vyradit` doklad k vyřazení (protokol) |
| `Dodavatel` | — | u `zalozit` |
| `Důvod` | — | u `vyradit` důvod vyřazení; u `rozhodnout` vysvětlení pro správce |
| `Datum` | u `umistit`, `presunout`, `vyradit` | datum, ke kterému změna platí (rozvahový den) — zapíše se do historie a jako datum vyřazení |
| `Poznámka` | — | u `doplnit` a `zalozit` text o původu záznamu; u umístění a přesunu poznámka do historie |

Formáty: ceny jako číslo nebo text s čárkou či mezerami, data jako datum Excelu nebo `d. m. rrrr`. Řádek, který
nejde přečíst (chybí povinný údaj, neznámá akce, neznámé středisko, duplicitní `Zdroj`, příliš dlouhý text), se
v náhledu ukáže v **Chybách řádků** s číslem řádku v Excelu a neprovede se.

### Jak balíček vzniká

Balíček se sestavuje **mimo repozitář**, u zdrojových dat správce majetku, a před nahráním si ho lze prohlédnout
v Excelu. Podklady jsou obecně:

- **export evidence drobného majetku** z účetního systému k rozvahovému dni → řádky `doplnit` (cena za kus, datum
  zařazení, středisko převedené na kód ABRA Gen, účet `501700`) a `zalozit` pro položky, které v aplikaci chybí,
- **export odepisovaného majetku** → řádky `doplnit` (cena a datum, bez účtu),
- **schválený protokol o vyřazení** → řádky `vyradit` (datum = rozvahový den, důvod, doklad),
- **inventurní sešity** → `presunout` / `umistit` (podle kódu místnosti), `kusy` (opravy počtu), `zalozit` (nálezy bez
  inventárního čísla — bez ceny a bez data zařazení, čekají na účtárnu),
- **podklad účtárny k zařazení** po rozvahovém dni → `zalozit` (cena za kus rozpočítaná z dokladu, středisko, doklad),
- vše nejednoznačné (položka k vyřazení mimo schválený protokol, neexistující kód místnosti, podezřelé číslo,
  „není moje / jiná skupina“, položka bez protějšku v evidenci) → `rozhodnout` s vysvětlením v `Důvod`.

## Postup

### 1. Před prvním importem

- **Číselná řada:** Nastavení → Inventární čísla — zadejte **nejvyšší použité inventární číslo drobného majetku
  (i z dřívější evidence)**; aplikace čísluje od dalšího. Bez nastavené řady skončí řádky `zalozit` bez čísla
  jako konflikt.
- **Místnosti a skupiny:** všechny kódy místností a názvy skupin z balíčku musí v aplikaci existovat a být aktivní.
- **Žádná inventura ani inventarizace nesmí probíhat.** Náhled projde i během ní (s upozorněním), provedení ne.

### 2. Náhled

1. Nastavení → **Převzetí stavu** → **Vybrat soubor** → **Náhled**.
2. Aplikace porovná každý řádek s **aktuálním stavem v aplikaci** (ne se zálohou) a zařadí ho:
   - **Provede se** — změna proběhne,
   - **Beze změny** — už je hotovo (např. po předchozím nahrání); ukazuje se jen v počtech,
   - **Konflikt** — řádek nejde provést nebo by přepsal jiný údaj (viz níže),
   - **K rozhodnutí** — řádky `rozhodnout`.
3. Projděte **Souhrn po akcích**, **Kontrolní součty**, **Konflikty**, **Provede se částečně**, **K rozhodnutí**
   a **Chyby řádků** (tabulky ukazují nejvýš prvních 1 000 řádků; zbytek najdete v souboru podle čísla řádku).
   **Provede se částečně** jsou řádky Provede se, u kterých se doplní jen prázdná pole a jiný údaj v aplikaci se
   od balíčku liší (zůstane) — důvod je u řádku; rozpor můžete vyřešit ještě před provedením.

### 3. Provedení vybraných

1. V Souhrnu po akcích nechte zaškrtnuté akce, které chcete provést (výchozí: všechny, které mají něco k provedení).
   Provedou se **jen řádky ve stavu Provede se** — konflikty a K rozhodnutí nikdy.
2. **Provést vybrané** → potvrdit. **Vyřazení nejde vrátit.**
3. Zápis běží po dávkách (u velkého balíčku i minuty). Server si plán spočítá znovu ze souboru, takže položka, která
   se od náhledu změnila, se přeskočí.
4. Výsledek ukáže počty **provedeno / přeskočeno / částečně provedeno**, kontrolní součty po provedení a tlačítko
   **Stáhnout neprovedené řádky (Excel)** (řádek, akce, inventární číslo, název, důvod). Náhled se pak načte znovu —
   provedené řádky v něm jsou Beze změny. Když se nový náhled nenačte, hláška o výsledku provedení zůstane a chyba
   náhledu se připíše pod ni; náhled pak načtěte znovu tlačítkem.
5. Dvě akce nad toutéž položkou v jednom balíčku (např. dvě opravy kusů, nebo oprava kusů a vyřazení) se navzájem
   nepřepíšou: druhá se přeskočí s důvodem „Položku už změnil jiný řádek balíčku (řádek N)“.

Pořadí zápisu: doplnění → opravy kusů → první umístění → přesuny → založení → vyřazení.

## Co se zapíše

- **Nic se nepřepisuje.** Doplňuje se jen prázdné pole; jiná hodnota, kterou už někdo v aplikaci zadal, zůstane
  a řádek je Konflikt (nebo Částečně provedeno, viz níže).
- **Historie umístění** u prvního umístění, přesunu a založení s místností nese **datum ze sloupce `Datum`**
  (rozvahový den), ne den importu. U prvního umístění a přesunu je poznámka `Poznámka` řádku, jinak „Inventura
  k 30. 9. 2026“; přesun má číslo protokolu jako každý jiný přesun. U **založené položky s místností** je poznámka
  vždy „Založeno převzetím stavu“ (`Poznámka` řádku jde do Původu záznamu) a bez vyplněného `Datum` dostane historie
  **čas importu** — u `zalozit` s kódem místnosti proto `Datum` vyplňte.
- **Vyřazení:** stav vyřazeno, datum vyřazení = `Datum`, důvod a doklad (jen do prázdného).
- **Založená položka** je skladem, dostane QR kód a v poli **Původ záznamu** (v detailu položky, vidí jen správa
  evidence) má na prvním řádku značku `[import:<Zdroj>]` a pod ní text z `Poznámka`. Značku neupravujte — podle ní
  aplikace pozná, že položka už existuje.
- Import **neposílá notifikace**. Každá dávka má v auditu souhrnný záznam (soubor, počty, změny po řádcích).

## Kontrolní součty

Hodnota položky = cena za kus × počet kusů. Počítá se jen **drobný majetek** (účet `501700`), vyřazené položky ne.

| Řádek | Význam |
|---|---|
| **Referenční stav** | počet a součet řádků `doplnit` a `zalozit` s účtem `501700` a cenou (cena × `Ks`, bez `Ks` 1 kus) — co říká účetní evidence a podklady k zařazení |
| **Po provedení** | aktivní drobný majetek v aplikaci — v náhledu jak bude vypadat po provedení **všech** řádků Provede se (simulace), po provedení skutečný stav v aplikaci (nevybrané a nezapsané řádky se nepočítají) |
| **Rozdíl z inventury** | (nové − původní ks) × cena za kus položky — přebytky a manka z inventury; počítají se opravy kusů, které už v aplikaci jsou (Beze změny), a v náhledu i ty, které se provedou (Provede se) |
| **Nové bez ceny** | počet zakládaných položek bez ceny (nálezy čekající na účtárnu) |
| **Mimo balíček** | aktivní drobný majetek v aplikaci, o kterém balíček vůbec nemluví |

Jak číst: **Po provedení** má odpovídat **Referenčnímu stavu** upravenému o **Rozdíl z inventury** a o položky
**Mimo balíček**. Jiný rozdíl znamená nevyřešený konflikt, neprovedený řádek nebo chybu v balíčku — dohledejte ho
dřív, než budete pokračovat na dalším prostředí. Náhled počítá se všemi řádky Provede se, i když některé akce
nezaškrtnete; skutečný stav ukáže až součet po provedení.

## Konflikt, K rozhodnutí, Částečně provedeno

**Konflikt** — řádek se neprovede. Typické důvody (text je u řádku):

- údaj v aplikaci se liší od balíčku (cena, datum, středisko, účet, důvod či doklad vyřazení),
- položka s daným inventárním číslem v aplikaci není nebo číslu odpovídá víc položek,
- místnost s daným kódem v aplikaci není (nebo není aktivní), položka už je v jiné místnosti (u `umistit`),
- počet kusů v aplikaci neodpovídá `Původní ks`, u vyřazení neodpovídá `Ks` (částečné vyřazení se nedělá),
- položka je už vyřazená (doplnění, umístění, oprava kusů) — vyřazenou položku import nemění,
- u vyřazení: položka je přiřazená držiteli nebo v servisu (import přiřazení sám neuzavírá — nejdřív ji vraťte),
- u založení: číslo už existuje, je v balíčku víckrát, patří do číselné řady (od startu výš přiděluje čísla jen
  aplikace), řada není nastavená, skupina neexistuje.

Co s tím: rozhodněte, který údaj platí. Když je chyba **v aplikaci**, opravte ji v aplikaci běžnou cestou (úprava
položky — účetní údaje mění správa evidence; přesun; vrácení; vyřazení). Když je chyba **v balíčku**, opravte balíček.
Pak nahrajte balíček znovu — hotové řádky budou Beze změny.

**K rozhodnutí** — řádky `rozhodnout`; import je nikdy neprovede. Seznam projděte s účtárnou či zodpovědnými
osobami, každý případ vyřešte ručně v aplikaci, nebo v balíčku změňte akci a nahrajte ho znovu.

**Částečně provedeno** — hlavně u `doplnit`: prázdná pole se doplnila, ale jiné pole má v aplikaci jinou hodnotu,
která zůstala. Řádek je ve staženém souboru neprovedených s důvodem; rozpor vyřešte jako konflikt.

## Opakované spuštění

Balíček jde nahrát a provést **kolikrát chcete** — hotové řádky vyjdou jako Beze změny a nic se nezdvojí
(založené položky aplikace pozná podle značky `[import:<Zdroj>]`). Proto:

- `Zdroj` řádku mezi verzemi balíčku **neměňte** — jinak by se položka založila podruhé,
- když se zápis zastaví na chybě dávky, **předchozí dávky zůstanou zapsané**; po kontrole stačí provést znovu,
- když odpověď serveru nedorazí (výpadek spojení), aplikace načte nový náhled — provedené řádky v něm uvidíte jako
  Beze změny.

## Nasazení a pořadí prostředí

Postupujte vždy **lokálně → test → produkce** a na každém prostředí zkontrolujte kontrolní součty a vzorek položek
(detail: datum zařazení, středisko, účet; historie umístění s datem rozvahového dne; vyřazené položky).

1. **Lokálně na kopii databáze** (`appintegraf_test` v AMPPS): migrace `npm run db:equipment-migrate`, pak
   `npx prisma generate` a restart běžícího dev serveru; nastavit číselnou řadu; náhled, provedení, kontrolní součty.
2. **Test server:** záloha databáze → (při prvním nasazení Majetku na server) ruční migrace **před** nasazením →
   nasazení (další migrace spustí deploy skript sám) → ověření sloupců → nastavení řady → import → kontrola.
3. **Produkce:** domluvit se s **Michalem** (spravuje server a nasazení) → **záloha `mysqldump`** → (při prvním
   nasazení Majetku na server) ruční migrace **před** nasazením → nasazení → ověření sloupců → nastavení řady →
   import → kontrolní součty → předání seznamu K rozhodnutí správci majetku.

**Migrace:** sloupce pro datum zařazení, středisko, účet, doklad k vyřazení a původ záznamu přidává migrace
`*_equipment_baseline_fields` (jen přidává, spustit opakovaně je bezpečné). Běžně ji spouští deploy skript sám.
**Při prvním nasazení** Majetku na daný server ale deploy skript krok migrací teprve přináší a napoprvé ho
nespustí (běžící skript dočte starou verzi — viz `lib/equipment/CLAUDE.md`, „Pozor na první nasazení“). Proto
se tam migrace Majetku spustí **ručně předem**: po záloze databáze `npm run db:equipment-migrate` z nové verze kódu,
nebo SQL soubory přes `git show origin/<větev>:prisma/migrations/<…>/migration.sql | sudo mysql <db>` (všechny
migrace ze seznamu `SQL_PATHS`, jsou idempotentní). Po nasazení ověřte, že sloupce existují.

**Číselnou řadu nastavte na každém prostředí před importem** — zakládání bez inventárního čísla bez ní neproběhne.
