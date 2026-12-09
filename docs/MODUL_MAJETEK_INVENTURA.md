# Majetek – postup inventarizace

Krátký návod k inventarizaci drobného majetku v modulu **Majetek**. Inventarizace (např. „Inventarizace 2026“ k datu
konce účetního období) se skládá z **inventur skupin**: každou skupinu majetku inventarizuje její zodpovědná osoba,
správa evidence inventury schvaluje a nakonec se tiskne a podepisuje inventurní soupis.

Technická pravidla jsou v `lib/equipment/CLAUDE.md` (sekce Inventura v2).

## Kdo co dělá

| Role | Kdo | Co dělá |
|---|---|---|
| **Správa evidence** | Majetek Editor / Admin (účtárna, správce) | Zakládá, spouští, schvaluje, vrací a uzavírá inventarizaci, tiskne soupisy |
| **Správce modulu** | Majetek Admin | Navíc nastavení: zodpovědné osoby skupin, příprava dat, import cen |
| **Zodpovědný za skupinu** | uživatel určený u skupiny | Inventuru své skupiny: skenování, rozdíly, odevzdání |

## Správce: před spuštěním

Vše z tohoto seznamu udělejte **před spuštěním** — během inventarizace je Příprava dat zablokovaná.

1. **Zodpovědné osoby:** Nastavení → Skupiny majetku — každá aktivní skupina s majetkem musí mít zodpovědného.
   Bez něj inventarizaci nejde spustit (aplikace vypíše, kterým skupinám chybí).
2. **Přístup do modulu:** zodpovědným dejte v uživatelích oprávnění **Majetek: Čtení**. Modul pak uvidí v menu
   a zapisovat mohou jen do svých skupin.
3. **Místnosti a držitelé:** Nastavení → Příprava dat — zařadit položky do místností a přiřadit držitele
   podle původní evidence.
4. **Štítky:** vytisknout a nalepit QR štítky na položky i na místnosti (u každých dveří).
5. **Ceny:** Nastavení → Ceny z ABRA Gen — nahrát export evidence drobného majetku, zkontrolovat náhled
   (spárováno / nespárováno / konflikt) a zapsat vybrané. Jde to i během inventarizace; položky bez ceny
   soupis ukáže zvlášť.

## Správce: průběh inventarizace

1. **Založit:** Majetek → Inventarizace → název, **k datu**, osoba odpovědná za provedení inventarizace
   (dostává upozornění na odevzdané inventury a podepisuje soupis).
2. **Spustit:** v detailu inventarizace „Spustit“. Pro každou skupinu s majetkem vznikne inventura přidělená jejímu
   zodpovědnému. Skupiny se štítky se inventarizují **skenem**, skupiny bez štítků (auta, budovy, software)
   **dokladem**. Najednou může probíhat jen jedna inventarizace.
3. **Sledovat:** detail ukazuje u každé skupiny stav (Probíhá / Odevzdaná / Schválená) a počty nalezených.
   Odkaz na skupinu otevře její inventuru včetně rozdílů s vysvětlením.
4. **Schválit nebo vrátit:** u odevzdané skupiny
   - **Schválit** — stav skupiny se zmrazí; soupis se od té chvíle tiskne jen z tohoto stavu a nic už nejde měnit,
   - **Vrátit k doplnění** — s povinnou poznámkou, co doplnit; zodpovědný ji uvidí v inventuře a odevzdá znovu.
5. **Uzavřít:** jde až po schválení všech skupin.
6. **Vytisknout a podepsat:** inventurní soupis a protokol rozdílů (PDF, pro další práci XLSX) za každou skupinu
   i souhrnný za inventarizaci. Dokud skupina není schválená (souhrn: dokud není inventarizace uzavřená), je PDF jen
   **náhled** s vodoznakem „NÁHLED — neschváleno“. Podepisuje zodpovědný, který inventuru odevzdal, a osoba
   odpovědná za provedení inventarizace, datum se doplní rukou.

## Zodpovědný: inventura skupiny skenem

1. Na telefonu otevřete Majetek → **Inventura** → **Moje inventury** a vyberte svou skupinu.
2. **Naskenujte QR místnosti** (u dveří). Uvidíte, co tu z vaší skupiny má být.
3. **Skenujte položky.** Výsledek je vždy vidět nad kamerou:
   - **Nalezeno** — položka sem patří,
   - **Nalezeno jinde** — položka je v evidenci jinde; zapíše se, kde jste ji našli (evidence se nemění),
   - **Navíc** — položka vaší skupiny, která v seznamu nebyla,
   - položka **jiné skupiny** — jen informace, komu patří; nic se nezapíše,
   - opakovaný sken nic nezdvojí.
4. **Počítané položky** (víc kusů pod jedním číslem): po skenu zadejte zjištěný počet. Počet 0 = chybí.
5. **Položka bez štítku nebo s poškozeným štítkem:** „Najít ručně“ a označit v seznamu.
6. **Položka bez místnosti v evidenci:** po nálezu nabídne „Zapsat místnost“ — zapíše místnost, kde jste ji našli.
7. **Hotovo v místnosti** (nebo znovu sken QR místnosti): souhrn nalezených a chybějících s fotkami.
   Místnost jde znovu otevřít, dokud inventuru neodevzdáte.
8. **Rozdíly:** u každé chybějící položky napište **vysvětlení** (povinné), případně navrhněte vyřazení.
   U položky nalezené jinde lze rovnou tlačítkem **Přesunout** přesunout položku do zjištěné místnosti
   (s protokolem). Počítaná položka nalezená bez zadaného počtu je tu jako **Zbývá spočítat** — tlačítkem
   **Zadat počet** ho doplníte.
9. **Odevzdat:** zobrazí souhrn; bez vysvětlení u chybějících a bez počtu u počítaných položek odevzdat nejde. Osoba odpovědná za provedení
   inventarizace dostane upozornění. Po odevzdání už skenovat nejde — pokud správce inventuru vrátí, dostanete
   upozornění, v inventuře uvidíte jeho poznámku a můžete pokračovat.

## Zodpovědný: inventura dokladem

Pro skupiny bez štítků (auta, budovy, software). Na záložce **Položky** zaškrtněte položky, které doklad ověřuje
(nebo „Vybrat vše neověřené“), zapište **doklad** (např. technický průkaz, číslo faktury nebo licence)
a potvrďte **Ověřit dokladem**. Co dokladem ověřit nejde (např. prodané auto), vysvětlete v **Rozdílech**.
Pak **Odevzdat** stejně jako u skenu.

## Dobré vědět

- Při výpadku signálu aplikace řekne, zda se sken mohl uložit; sken stačí zopakovat.
- Dva telefony v jedné inventuře se nepřepíšou — když druhý mezitím otevřel jinou místnost, aplikace požádá
  o obnovení.
- Změna položky po schválení (přesun, nová cena, přejmenování) soupis už nezmění.
- Inventuru skupiny může dělat vždy **současný** zodpovědný za skupinu (a správa evidence). Když se zodpovědný
  během inventarizace změní, práce přejde na nového.
- Během inventarizace se starší inventura skupiny ani celé firmy nezakládá — inventury skupin jsou v ní
  (Majetek → Inventura → Moje inventury). Inventuru místnosti správa evidence založit může.
