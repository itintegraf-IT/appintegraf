import { describe, expect, it } from "vitest";
import { parsePsPlastyOrderText } from "./psplasty";
import { parseSfaOrderText } from "./sfa";
import { parseJepaOrderText } from "./jepa";
import { parseJokeyOrderText } from "./jokey";
import { detectOrderPdfTemplate } from "./registry";

describe("parsePsPlastyOrderText", () => {
  it("parsuje VO objednávku s položkami a množstvími", () => {
    const text = `OBJEDNÁVKA \tVO-2025-001969
Číslo dokladu.: \tVO-2025-001969
Datum: \t17.10.2025
PS PLASTY CZ s.r.o.
Popis \tČíslo \tCena za jedn. \tCena bez DPH \tDPH \tCena celekm:\tMnožství
18751 \tks\t1 000
000,00
IML ZORBA, \tSmetanový jogurt bílý
10%, \tMlékárna Stříbro na kbelík
0,33 \t330 000,00 \t21,00 \t0,00\t% \t330 000,00
17394 \tks\t27 000,00\tIML Gastro servis, \tPomazankové
tradiční \t1 kg
0,33 \t8 910,00 \t21,00 \t0,00\t% \t8 910,00
Cena celkem bez DPH
495 880,00
CZK
Celkem DPH
104 134,80
Cena IML, \tnákld \t1 130 000 ks - 0,44 \tkč \t/ set. IML etikety, \tprosím poslat do PS Plasty, \tDěkuji.`;

    const r = parsePsPlastyOrderText(text);
    expect(r.orderNumber).toBe("VO-2025-001969");
    expect(r.orderDate).toBe("2025-10-17");
    expect(r.items.length).toBeGreaterThanOrEqual(2);
    expect(r.items[0].customerMaterialNo).toBe("18751");
    expect(r.items[0].yourMaterialNo).toBeNull();
    expect(r.items[0].itemNo).toBe("18751");
    expect(r.items[0].quantity).toBe(1000000);
    expect(r.items[0].price).toBe(0.33);
    expect(r.items[0].netAmount).toBe(330000);
    expect(r.items[1].customerMaterialNo).toBe("17394");
    expect(r.items[1].yourMaterialNo).toBeNull();
    expect(r.items[1].quantity).toBe(27000);
    expect(r.notes).toContain("PS Plasty");
  });

  it("VO Layout C: řádky bez IG v popisu páruje přes Číslo (kód klienta)", () => {
    const text = `OBJEDNÁVKA \tVO-2026-002430
Datum: \t08.12.2026
PS PLASTY CZ s.r.o.
Popis\tČíslo \tCena za jedn. \tCena celkem\tMnožství\tPožadované
datum dodání
18752 \tks\t275 000,00 \t0,2100 \t57 750,0000\t04.01.2027\tIML ZORBA, \tSmetanový jogurt bílý \t10%, \tMlékárna Stříbro
na víčko \t2-stepé na kbelík kulatý \t1 080 ml, PP - \tbílé
(08/25) AK1
18743 \tks\t100 000,00 \t0,4190 \t41 900,0000\t04.01.2027\tIML Srdce Domova, \tSmetanový jogurt \t10%, \tMlékárna
Stříbro na kbelík kulatý \t1 080 ml, PP, \ts ručkou \t, bez
pojistky - \tbílý \t(09/25)
18744 \tks\t100 000,00 \t0,2100 \t21 000,0000\t04.01.2027\tIML Srdce Domova, \tSmetanový jogurt \t10%, \tMlékárna
Stříbro na víčko \t2-stepé na kbelík kulatý \t1 080 ml, PP -
bílé \t(09/25)
Cena celkem bez DPH
121 050,00
CZK
Celkem s DPH`;

    const r = parsePsPlastyOrderText(text);
    expect(r.orderNumber).toBe("VO-2026-002430");
    expect(r.items).toHaveLength(3);

    expect(r.items[0].customerMaterialNo).toBe("18752");
    expect(r.items[0].yourMaterialNo).toBeNull();
    expect(r.items[0].itemNo).toBe("18752");
    expect(r.items[0].quantity).toBe(275000);

    expect(r.items[1].customerMaterialNo).toBe("18743");
    expect(r.items[1].yourMaterialNo).toBeNull();
    expect(r.items[1].itemNo).toBe("18743");
    expect(r.items[1].quantity).toBe(100000);

    expect(r.items[2].customerMaterialNo).toBe("18744");
    expect(r.items[2].yourMaterialNo).toBeNull();
    expect(r.items[2].itemNo).toBe("18744");
    expect(r.items[2].quantity).toBe(100000);

    expect(r.warnings.some((w) => /chybí Kód IG i kód klienta/i.test(w))).toBe(
      false
    );
  });

  it("Layout B bez IG v popisu stále vezme Číslo jako kód klienta", () => {
    const text = `OBJEDNÁVKA VO-2026-002100
Datum: 1.9.2026
Popis Číslo Množství Cena za jedn. Cena bez DPH DPH Cena celkem:
IML Srdce Domova, Smetanový jogurt 10%, Mlékárna Stříbro na víčko (09/25)
18744
100 000,00 ks
0,21 21 000,00 21,00 0,00 21 000,00
Cena celkem bez DPH
21 000,00`;

    const r = parsePsPlastyOrderText(text);
    expect(r.items).toHaveLength(1);
    expect(r.items[0].customerMaterialNo).toBe("18744");
    expect(r.items[0].yourMaterialNo).toBeNull();
    expect(r.items[0].itemNo).toBe("18744");
    expect(r.items[0].quantity).toBe(100000);
  });

  it("parsuje layout B s Kódem IG v popisu a Číslem zákazníka", () => {
    const text = `OBJEDNÁVKA VO-2026-002100
Číslo dokladu.: VO-2026-002100
Datum: 1.9.2026
PS PLASTY CZ s.r.o.
Popis Číslo Množství Cena za jedn. Cena bez DPH DPH Cena celkem:
IML HASOFT STAVLEP - kbelík kulatý 1 180 ml, PP, s ručkou - červený 02-03-323 (08/26) AK2
10828
1 500,00 ks
0,81 1 215,00 21,00 0,00 1 215,00
IML HASOFT STĚNUSPRAV - kbelík kulatý 1 180 ml, PP, s ručkou - červený 02-03-324 (08/26) AK2
19600
30 000,00 ks
0,81 24 300,00 21,00 0,00 24 300,00
IML STACHEMA ADHÉZNÍ MŮSTEK - kbelík kulatý 1 180 ml, PP, s ručkou - bílý 02-03-494 (08/26) AK2
10725
5 000,00 ks
0,81 4 050,00 21,00 0,00 4 050,00
Cena celkem bez DPH
39 285,00
CZK
Celkem DPH
8 249,85
Celkem s DPH
47 534,85
Prosím poslat do PS EUROPLAST. Cena za kus IML 0,810Kč.`;

    const r = parsePsPlastyOrderText(text);
    expect(r.orderNumber).toBe("VO-2026-002100");
    expect(r.orderDate).toBe("2026-09-01");
    expect(r.items.length).toBe(3);
    expect(r.items[0].yourMaterialNo).toBe("02-03-323");
    expect(r.items[0].customerMaterialNo).toBe("10828");
    expect(r.items[0].quantity).toBe(1500);
    expect(r.items[0].price).toBe(0.81);
    expect(r.items[0].netAmount).toBe(1215);
    expect(r.items[1].yourMaterialNo).toBe("02-03-324");
    expect(r.items[1].customerMaterialNo).toBe("19600");
    expect(r.items[1].quantity).toBe(30000);
    expect(r.items[2].yourMaterialNo).toBe("02-03-494");
    expect(r.items[2].customerMaterialNo).toBe("10725");
    expect(r.notes).toContain("PS EUROPLAST");
  });

  it("parsuje layout B na jednom řádku", () => {
    const text = `OBJEDNÁVKA VO-2026-002100
Datum: 1.9.2026
Popis Číslo Množství Cena za jedn. Cena bez DPH DPH Cena celkem:
IML HASOFT STAVLEP - kbelík 02-03-323 (08/26) AK2 10828 1 500,00 ks 0,81 1 215,00 21,00 0,00 1 215,00
Cena celkem bez DPH
1 215,00`;

    const r = parsePsPlastyOrderText(text);
    expect(r.items.length).toBe(1);
    expect(r.items[0].yourMaterialNo).toBe("02-03-323");
    expect(r.items[0].customerMaterialNo).toBe("10828");
    expect(r.items[0].quantity).toBe(1500);
    expect(r.items[0].price).toBe(0.81);
  });

  it("parsuje layout C (QI: Číslo zákazníka + datum na řádku, IG v popisu)", () => {
    const text = `OBJEDNÁVKA \tVO-2026-002215
Datum: \t11.11.2026
PS PLASTY CZ s.r.o.
Popis\tČíslo \tCena za jedn. \tCena celkem\tMnožství\tPožadované
datum dodání
16040 \tks\t50 000,00 \t0,6430 \t32 150,0000\t25.11.2026\tIML Krajanka žervé \t1kg na kbelík kulatý \t1 180 ml, PP, \tbílý,
s ručkou bílou \t02-03-253 (11/26) AK1
16041 \tks\t50 000,00 \t0,3210 \t16 050,0000\t25.11.2026\tIML Krajanka žervé \t1kg na víčko na kbelík kulatý \t1 180 ml,
PP, \tbílé \t02-02-253 (11/26) AK1
Celkem s DPH
CZK
48 200,00
10 122,00
CZK\t58 322,00
Cena celkem bez DPH
Celkem DPH`;

    const r = parsePsPlastyOrderText(text);
    expect(r.orderNumber).toBe("VO-2026-002215");
    expect(r.orderDate).toBe("2026-11-11");
    expect(r.totalAmount).toBe(48200);
    expect(r.items).toHaveLength(2);
    expect(r.items[0].customerMaterialNo).toBe("16040");
    expect(r.items[0].yourMaterialNo).toBe("02-03-253");
    expect(r.items[0].itemNo).toBe("02-03-253");
    expect(r.items[0].quantity).toBe(50000);
    expect(r.items[0].price).toBe(0.643);
    expect(r.items[0].netAmount).toBe(32150);
    expect(r.items[0].deliveryDate).toBe("2026-11-25");
    expect(r.items[0].description).toContain("IML Krajanka");
    expect(r.items[0].description).toContain("02-03-253");
    expect(r.items[1].customerMaterialNo).toBe("16041");
    expect(r.items[1].yourMaterialNo).toBe("02-02-253");
    expect(r.items[1].quantity).toBe(50000);
    expect(r.items[1].price).toBe(0.321);
    expect(r.items[1].netAmount).toBe(16050);
    expect(r.items[1].deliveryDate).toBe("2026-11-25");
    expect(r.warnings.filter((w) => /množství/i.test(w))).toEqual([]);
  });

  it("layout C: IG zlomený přes řádek (mezera v kódu) se normalizuje", () => {
    // VO-2026-002314: víčka s IG uprostřed zlomu → „02-02- 358“ / „02- 02-200“
    const text = `OBJEDNÁVKA \tVO-2026-002314
Datum: \t24.11.2026
PS PLASTY CZ s.r.o.
Popis\tČíslo \tCena za jedn. \tCena celkem\tMnožství\tPožadované
datum dodání
17208 \tks\t59 220,00 \t0,1460 \t8 646,1200\t11.12.2026\tIML na kelímek PG 23 - 225ml Česká chuť
Salámová pikantní pomazánka \t150g ATLANTIK 02-01-358 (02/24)
17209 \tks\t59 220,00 \t0,0730 \t4 323,0600\t11.12.2026\tIML na víčko na kelímek PG \t23 - 225ml Česká chuť
Salámová pikantní pomazánka \t150g ATLANTIK 02-02-
358 (02/24)
13635 \tks\t69 090,00 \t0,1500 \t10 363,5000\t11.12.2026\tIML na kelímek PG 23 - 225ml Česká chuť
Sýrovo-česneková pomazánka \t150g GASTRO-MENU 02-01-200 (01/22)
13636 \tks\t69 090,00 \t0,0750 \t5 181,7500\t11.12.2026\tIML na víčko na kelímek PG \t23 - 225ml Česká chuť
Sýrovo-česneková pomazánka \t150g GASTRO-MENU 02-
02-200 (01/22)
Cena celkem bez DPH
Celkem DPH`;

    const r = parsePsPlastyOrderText(text);
    expect(r.orderNumber).toBe("VO-2026-002314");
    expect(r.items).toHaveLength(4);

    const byCustomer = Object.fromEntries(
      r.items.map((it) => [it.customerMaterialNo, it])
    );
    expect(byCustomer["17208"]?.yourMaterialNo).toBe("02-01-358");
    expect(byCustomer["17208"]?.itemNo).toBe("02-01-358");
    expect(byCustomer["17209"]?.yourMaterialNo).toBe("02-02-358");
    expect(byCustomer["17209"]?.itemNo).toBe("02-02-358");
    expect(byCustomer["13635"]?.yourMaterialNo).toBe("02-01-200");
    expect(byCustomer["13636"]?.yourMaterialNo).toBe("02-02-200");
    expect(byCustomer["13636"]?.itemNo).toBe("02-02-200");
    expect(r.warnings.filter((w) => /Kód IG/i.test(w))).toEqual([]);
  });
});

describe("parseSfaOrderText", () => {
  it("parsuje SFA PURCHASE ORDER", () => {
    const text = `SFA Packaging B.V.
PURCHASE ORDER
Page : 1 / 1
IK251631
1805
20-10-2025
EUR
Product \tSFAcode \tDescription \tQuantity \tUnit \tDelivery
403583 \t403583 \tIML bak 750ml Primar Bacalao \t25.000 \tPcs \t13-11-2025
Packaging: 25.000 EURO single use x \t1pcs (Non-Stackable)
403584 \t403584 \tIML bak 750ml Primar Viltgryte \t75.000 \tPcs \t13-11-2025
Packaging: 75.000 EURO single use x \t1pcs (Non-Stackable)`;

    const r = parseSfaOrderText(text);
    expect(r.orderNumber).toBe("IK251631");
    expect(r.orderDate).toBe("2025-10-20");
    expect(r.currency).toBe("EUR");
    expect(r.items).toHaveLength(2);
    expect(r.items[0].customerMaterialNo).toBe("403583");
    expect(r.items[0].quantity).toBe(25000);
    expect(r.items[0].deliveryDate).toBe("2025-11-13");
    expect(r.items[1].quantity).toBe(75000);
  });

  it("parsuje italský SFA PURCHASE ORDER ODA* (jeden sloupec kódu)", () => {
    const text = `SFA Packaging Italia S.r.l.
PURCHASE ORDER
Page : 1 / 1
ODA26258
1805
03-11-2026
EUR
Product \tDescription \tQuantity \tUnit \tDelivery
403434 \tIML cup 400ml Yogurt Bianco \t125.000 \tPcs \t30-11-2026
Packaging: 125.000 EURO single use x \t1pcs (Non-Stackable)
403435 \tIML lid 400ml Yogurt Bianco \t125.000 \tPcs \t30-11-2026
Packaging: 125.000 EURO single use x \t1pcs (Non-Stackable)`;

    const r = parseSfaOrderText(text);
    expect(r.orderNumber).toBe("ODA26258");
    expect(r.orderDate).toBe("2026-11-03");
    expect(r.currency).toBe("EUR");
    expect(r.items).toHaveLength(2);
    expect(r.items[0].customerMaterialNo).toBe("403434");
    expect(r.items[0].yourMaterialNo).toBe("403434");
    expect(r.items[0].quantity).toBe(125000);
    expect(r.items[0].deliveryDate).toBe("2026-11-30");
    expect(r.items[1].customerMaterialNo).toBe("403435");
    expect(r.warnings).toEqual([]);
  });

  it("parsuje SFA multiline s IG kódem a qty na dalším řádku (IK261703)", () => {
    const text = `SFA Packaging B.V.
PURCHASE ORDER
Page : 1 / 1
IK261703
1805
09-11-2026
EUR
Product \tSFAcode \tDescription \tQuantity \tUnit \tDelivery
07-03-003 etiketa \t403113 \tIML Cup 480ml 945503 Kumars CP CHIC
500G
5.000 \tPcs \t09-11-2026
07-01-003 dno \t403114 \tBottomlabel Cup 480ml 118mm 945503
Kumars CP CHIC 500G
5.000 \tPcs \t09-11-2026`;

    const r = parseSfaOrderText(text);
    expect(r.orderNumber).toBe("IK261703");
    expect(r.orderDate).toBe("2026-11-09");
    expect(r.currency).toBe("EUR");
    expect(r.items).toHaveLength(2);
    expect(r.items[0].yourMaterialNo).toBe("07-03-003");
    expect(r.items[0].customerMaterialNo).toBe("403113");
    expect(r.items[0].quantity).toBe(5000);
    expect(r.items[0].deliveryDate).toBe("2026-11-09");
    expect(r.items[0].description).toContain("Kumars");
    expect(r.items[0].description).toContain("500G");
    expect(r.items[1].yourMaterialNo).toBe("07-01-003");
    expect(r.items[1].customerMaterialNo).toBe("403114");
    expect(r.items[1].quantity).toBe(5000);
    expect(r.items[1].deliveryDate).toBe("2026-11-09");
    expect(r.items[1].description).toContain("Kumars");
    expect(r.warnings).toEqual([]);
  });

  it("parsuje SFA IK261797 včetně single-code multiline a SFA mezi kódy", () => {
    const text = `SFA Packaging B.V.
PURCHASE ORDER
Page : 1 / 1
IK261797
1805
25-11-2026
EUR
Product \tSFAcode \tDescription \tQuantity \tUnit \tDelivery
402682 \tIML Cup 180ml Morrison Brussels Paté \t105.000 \tPcs \t15-12-2026
403163 \tIML Lid 180ml Morrisons Brussels Paté \t105.000 \tPcs \t15-12-2026
402777 \tIML Cup 180ml Morrison Brussels Paté
Reduced Fat 2019
40.000 \tPcs \t15-12-2026
403167 \tIML Lid 180ml Morrisons Brussels Paté
Reduced Fat
40.000 \tPcs \t15-12-2026
403849 \t403849 \tIML Cup 180ml Coop Brussels Paté \t50.000 \tPcs \t15-12-2026
403850 \t403850 \tIML Lid 180ml Coop Brussels Paté \t50.000 \tPcs \t15-12-2026
404176 SFA \t404176 \tIML Cup 180ml ALDI UK Brussels Paté \t400.000 \tPcs \t15-12-2026
404177 SFA \t404177 \tIML Lid 180ml ALDI UK Brussels Paté \t400.000 \tPcs \t15-12-2026
404178 SFA \t404178 \tIML Cup 180ml ALDI UK Ardennes Paté \t135.000 \tPcs \t15-12-2026
404179 SFA \t404179 \tIML Lid 180ml ALDI UK Ardennes Paté \t135.000 \tPcs \t15-12-2026
404180 SFA \t404180 \tIML Cup 180ml ALDI UK Brussels Paté
Reduced Fat
270.000 \tPcs \t15-12-2026
404181 SFA \t404181 \tIML Lid 180ml ALDI UK Brussels Paté
Reduced Fat
270.000 \tPcs \t15-12-2026`;

    const r = parseSfaOrderText(text);
    expect(r.orderNumber).toBe("IK261797");
    expect(r.orderDate).toBe("2026-11-25");
    expect(r.items).toHaveLength(12);
    expect(r.items.map((it) => it.customerMaterialNo)).toEqual([
      "402682",
      "403163",
      "402777",
      "403167",
      "403849",
      "403850",
      "404176",
      "404177",
      "404178",
      "404179",
      "404180",
      "404181",
    ]);
    expect(r.items[2]?.quantity).toBe(40000);
    expect(r.items[2]?.description).toContain("Reduced Fat 2019");
    expect(r.items[3]?.quantity).toBe(40000);
    expect(r.items[3]?.description).toContain("Reduced Fat");
    expect(r.items[6]?.yourMaterialNo).toBe("404176");
    expect(r.items[6]?.customerMaterialNo).toBe("404176");
    expect(r.items[6]?.quantity).toBe(400000);
    expect(r.items[10]?.quantity).toBe(270000);
    expect(r.items[10]?.description).toContain("Reduced Fat");
    expect(r.items[11]?.quantity).toBe(270000);
    expect(r.warnings.filter((w) => /přeskoč|vypadá na/i.test(w))).toEqual([]);
  });

  it("varuje při orphaned qty řádku bez položky", () => {
    const text = `SFA Packaging B.V.
PURCHASE ORDER
IK261000
20-10-2025
EUR
Product \tSFAcode \tDescription \tQuantity \tUnit \tDelivery
403583 \t403583 \tIML bak 750ml Test \t25.000 \tPcs \t13-11-2025
40.000 \tPcs \t15-12-2026`;

    const r = parseSfaOrderText(text);
    expect(r.items).toHaveLength(1);
    expect(r.warnings.some((w) => /množstvím|přiřadit k položce|vypadá na/i.test(w))).toBe(
      true
    );
  });

  it("parsuje SFA dual multiline se zalomeným popisem (IK261735)", () => {
    const text = `SFA Packaging B.V.
PURCHASE ORDER
Page : 1 / 2
IK261735
1805
13-11-2026
EUR
Product \tSFAcode \tDescription \tQuantity \tUnit \tDelivery
403902 \t403902 \tIML Cup 280ml AH Pasta Sauce 5
Formaggio - 301821
27.000 \tPcs \t13-11-2026
403903 \t403903 \tIML Lid 95mm AH Pasta Sauce 5
Formaggio - 301829
65.000 \tPcs \t13-11-2026
403908 \t403908 \tIML Cup 280ml AH Pasta Sauce Funghi -
301824
25.000 \tPcs \t13-11-2026

-- 1 of 2 --

Page : 2 / 2
IK261735
1805
13-11-2026
EUR
Product \tSFAcode \tDescription \tQuantity \tUnit \tDelivery
403797 \t403797 \tIML Beker 280ml AH Pastasaus Arrabbiata
301702
25.000 \tPcs \t13-11-2026`;

    const r = parseSfaOrderText(text);
    expect(r.orderNumber).toBe("IK261735");
    expect(r.orderDate).toBe("2026-11-13");
    expect(r.currency).toBe("EUR");
    expect(r.items).toHaveLength(4);
    expect(r.items[0].yourMaterialNo).toBe("403902");
    expect(r.items[0].customerMaterialNo).toBe("403902");
    expect(r.items[0].quantity).toBe(27000);
    expect(r.items[0].deliveryDate).toBe("2026-11-13");
    expect(r.items[0].description).toContain("Formaggio");
    expect(r.items[1].yourMaterialNo).toBe("403903");
    expect(r.items[1].customerMaterialNo).toBe("403903");
    expect(r.items[1].quantity).toBe(65000);
    expect(r.items[2].yourMaterialNo).toBe("403908");
    expect(r.items[2].quantity).toBe(25000);
    expect(r.items[3].yourMaterialNo).toBe("403797");
    expect(r.items[3].quantity).toBe(25000);
    expect(r.warnings).toEqual([]);
  });
});

describe("parseJepaOrderText", () => {
  it("parsuje JEPA objednávku a bere jen položky s množstvím", () => {
    const text = `OBJEDNÁVKA č.: \t25096
ze dne: \t13.10.2025
03.11.2025
JEPA Plastics a.s. \tIntegraf, s.r.o.
04-03-040 JME3502 Bio Matylda bílá \t- \tks 0,195 \t-
01-03-107 JME3590 Kozí jog. bílý BIO \t80 000 ks 0,195 \t15 600,00
04-03-110 JME3593 Kozí jog. jahoda \t20 000 ks 0,195 \t3 900,00
NOVÝ \tJME3591 Kozí jog. bifido bílý BIO \t- \tks 0,195 \t-
Celkem Kč bez DPH 23 400,00
Místo dodání: \tJEPA Plastics a.s., Bělá 99`;

    const r = parseJepaOrderText(text);
    expect(r.orderNumber).toBe("25096");
    expect(r.orderDate).toBe("2025-10-13");
    expect(r.totalAmount).toBe(23400);
    expect(r.items).toHaveLength(2);
    expect(r.items[0].yourMaterialNo).toBe("01-03-107");
    expect(r.items[0].customerMaterialNo).toBe("JME3590");
    expect(r.items[0].quantity).toBe(80000);
    expect(r.items[0].price).toBe(0.195);
    expect(r.items[0].netAmount).toBe(15600);
    expect(r.items[0].deliveryDate).toBe("2025-11-03");
    expect(r.items[1].quantity).toBe(20000);
  });
});

describe("parseJokeyOrderText", () => {
  it("parsuje Jokey Request s položkami", () => {
    const text = `Your Contact Person
AbgabeTermin 24.10.2025
Jokey Praha CZ s.r.o
22.10.2025\tRequest Nr. AN121853 / 499542
Attention: Please calculate each position separately!
Currency\tPlant Delivery Date\tQuantity\tDescription\tItem\tPos.
EUR\tCZ\tJET 56P crystal 100\t1 879170 22.000 pcs
material: clear gloss
Varnish: waterbased
Colours: CMYK + pant. 7505 + double white
Customer FOOD
EUR\tSR\tJETB 11 transparent 100\t2 863165 13.000 pcs
material: clear gloss
Customer FOOD
EUR\tCZ\tIML JETS 250_BOTTOM 870 crystal 100\t4 8004352 212.000 pcs
material: orange peel
Customer FOOD`;

    const r = parseJokeyOrderText(text);
    expect(r.orderNumber).toBe("AN121853");
    expect(r.orderDate).toBe("2025-10-22");
    expect(r.currency).toBe("EUR");
    expect(r.items.length).toBeGreaterThanOrEqual(3);
    expect(r.items[0].description).toBe("JET 56P crystal 100");
    expect(r.items[0].customerMaterialNo).toBe("879170");
    expect(r.items[0].quantity).toBe(22000);
    expect(r.items[0].deliveryDate).toBe("2025-10-24");
    expect(r.items[2].customerMaterialNo).toBe("8004352");
    expect(r.items[2].quantity).toBe(212000);
  });
});

describe("detectOrderPdfTemplate", () => {
  it("rozpozná šablony", () => {
    expect(detectOrderPdfTemplate("Purchase Order 4500210202\nOrkla Foods")?.key).toBe("orkla");
    expect(detectOrderPdfTemplate("OBJEDNÁVKA VO-2025-001969\nPS PLASTY")?.key).toBe("psplasty");
    expect(detectOrderPdfTemplate("Prosím poslat do PS EUROPLAST")?.key).toBe("psplasty");
    expect(detectOrderPdfTemplate("SFA Packaging B.V.\nPURCHASE ORDER\nIK251631")?.key).toBe("sfa");
    expect(detectOrderPdfTemplate("SFA Packaging Italia S.r.l.\nPURCHASE ORDER\nODA26258")?.key).toBe(
      "sfa"
    );
    expect(detectOrderPdfTemplate("OBJEDNÁVKA č.: 25096\nJEPA Plastics")?.key).toBe("jepa");
    expect(detectOrderPdfTemplate("Request Nr. AN121853\nJokey Praha")?.key).toBe("jokey");
    expect(
      detectOrderPdfTemplate("FRUTA Podivín, a.s.\nOBJEDNÁVKA\nČíslo dokladu 2600445")?.key
    ).toBe("fruta");
    expect(
      detectOrderPdfTemplate("PRIMÁTOR a.s.\nObjednávka zboží číslo:\n9000508\npavel.novak@primator.cz")
        ?.key
    ).toBe("primator");
  });
});
