import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { test as base, expect, type Browser, type Locator, type Page } from "@playwright/test";

import { REQUESTS_HREF, SKLADEM_HREF } from "../app/(dashboard)/equipment/_components/module-nav";
import { vycistitSlozkuVlny } from "../lib/e2e/snimky-cesta";

/**
 * Klávesnicové testy prvků sady modulu Majetek (redesign, vlna 0) a později snímky obrazovek.
 *
 * Spouští se proti lokální instanci nad kopií DB (ne proti produkci):
 *   PLAYWRIGHT_BASE_URL=http://127.0.0.1:3100 MAJETEK_E2E_USER=… MAJETEK_E2E_PASS=… \
 *     npx playwright test e2e/majetek-ui.spec.ts
 * Přihlašovací údaje jsou jen v proměnných prostředí, nikdy v repozitáři.
 *
 * Přihlášení proběhne jednou za běh (aplikace opakovaná přihlášení brzdí): fixture `majetekSession`
 * (rozsah worker) přihlásí účet a uloží session (`storageState`) do dočasného souboru mimo repozitář
 * (`MAJETEK_E2E_STATE`, jinak `os.tmpdir()`), testy ji pak používají přes `storageState`. Platná session
 * z dřívějšího běhu se použije znovu, propadlá se nahradí novým přihlášením. Celý soubor běží v jednom
 * workeru (`mode: "default"`), takže se nepřihlašuje paralelně. Další bloky (Tasky 4 a 7) používají
 * `test` z tohoto souboru a jsou přihlášené automaticky.
 */

/** Červená design systému (#D00016): fokus jí nikdy nesmí být. */
const PRIMARY_RED = "rgb(208, 0, 22)";

/** Bez diakritiky a malými písmeny (stejně jako normalizeEquipmentSearch v modulu). */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function e2eCredentials(): { user: string; pass: string } {
  const user = process.env.MAJETEK_E2E_USER;
  const pass = process.env.MAJETEK_E2E_PASS;
  if (!user || !pass) {
    throw new Error("Chybí proměnné MAJETEK_E2E_USER a MAJETEK_E2E_PASS (účet pro e2e na kopii DB).");
  }
  return { user, pass };
}

/**
 * Přihlášení přes /login (pole #username a #password z app/login/page.tsx) účtem z proměnných
 * MAJETEK_E2E_USER / MAJETEK_E2E_PASS. Účet nesmí mít zapnuté dvoufázové ověření.
 */
async function prihlasit(page: Page): Promise<void> {
  const { user, pass } = e2eCredentials();
  await page.goto("/login");
  await page.locator("#username").fill(user);
  await page.locator("#password").fill(pass);
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

/**
 * Soubor se session: z `MAJETEK_E2E_STATE`, jinak v `os.tmpdir()` s názvem podle adresy a účtu.
 * Nikdy uvnitř repozitáře (obsahuje přihlašovací cookie).
 */
function sessionFile(baseURL: string, user: string): string {
  const file = process.env.MAJETEK_E2E_STATE
    ? path.resolve(process.env.MAJETEK_E2E_STATE)
    : path.join(os.tmpdir(), `majetek-e2e-session-${createHash("sha256").update(`${baseURL}|${user}`).digest("hex").slice(0, 16)}.json`);
  const repo = path.resolve(__dirname, "..");
  if (file === repo || file.startsWith(repo + path.sep)) {
    throw new Error("MAJETEK_E2E_STATE nesmí ležet v repozitáři (soubor obsahuje přihlašovací cookie).");
  }
  return file;
}

/** Je uložená session pořád přihlášená (stránka modulu nepřesměruje na /login)? */
async function sessionIsValid(browser: Browser, baseURL: string, file: string): Promise<boolean> {
  if (!fs.existsSync(file)) return false;
  const context = await browser.newContext({ baseURL, storageState: file });
  try {
    const page = await context.newPage();
    await page.goto("/equipment");
    return !new URL(page.url()).pathname.startsWith("/login");
  } catch {
    return false;
  } finally {
    await context.close();
  }
}

/** Vrátí soubor s platnou session; přihlásí se jen tehdy, když uložená chybí nebo propadla. */
async function ensureSession(browser: Browser, baseURL: string): Promise<string> {
  const { user } = e2eCredentials();
  const file = sessionFile(baseURL, user);
  if (await sessionIsValid(browser, baseURL, file)) return file;
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await prihlasit(page);
    await context.storageState({ path: file });
    fs.chmodSync(file, 0o600);
  } finally {
    await context.close();
  }
  return file;
}

const test = base.extend<object, { majetekSession: string }>({
  majetekSession: [
    async ({ browser }, provide, workerInfo) => {
      const baseURL = workerInfo.project.use.baseURL ?? "http://localhost:3000";
      await provide(await ensureSession(browser, baseURL));
    },
    { scope: "worker" },
  ],
  // Druhý parametr fixture se jmenuje `provide` (ne `use`), aby ho eslint nepovažoval za React hook.
  storageState: async ({ majetekSession }, provide) => {
    await provide(majetekSession);
  },
});

// Celý soubor v jednom workeru (přebije fullyParallel z konfigurace): jedno přihlášení za běh.
test.describe.configure({ mode: "default" });

/**
 * Bez přihlašovacích údajů se celý soubor přeskočí (ne selže): `npm run test:e2e` spouští celou složku e2e
 * (i vyroba.spec.ts) a tyto testy potřebují účet na kopii DB. Přeskočený test nezakládá fixture, takže
 * `majetekSession` (a e2eCredentials, která by vyhodila chybu) se vůbec nezavolá.
 */
const MA_PRIHLASOVACI_UDAJE = Boolean(process.env.MAJETEK_E2E_USER && process.env.MAJETEK_E2E_PASS);
test.skip(
  !MA_PRIHLASOVACI_UDAJE,
  "Chybí MAJETEK_E2E_USER a MAJETEK_E2E_PASS (účet pro e2e na kopii DB) — testy modulu Majetek se přeskakují.",
);

test.describe("Select", () => {
  /** Admin seznam vybavení se sloupcovými filtry (Kategorie → filtr „Skupina…“). */
  const LIST_URL = "/equipment?scope=all";

  test.beforeEach(async ({ page }) => {
    await page.goto(LIST_URL);
  });

  const trigger = (page: Page) => page.getByRole("combobox", { name: "Skupina…", exact: true }).first();
  const listbox = (page: Page) => page.getByRole("listbox");

  test("klik otevře seznam voleb", async ({ page }) => {
    const button = trigger(page);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(listbox(page)).toBeVisible();
    await expect(listbox(page).getByRole("option").first()).toBeVisible();
  });

  test("psaní „nara“ zúží volby na skupiny s „nářadí“ (s diakritikou i bez)", async ({ page }) => {
    await trigger(page).click();
    await page.keyboard.type("nara");
    const options = listbox(page).getByRole("option");
    await expect(options.first()).toBeVisible();
    const labels = await options.allInnerTexts();
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(fold(label)).toContain("nara");
    expect(labels.some((label) => fold(label).includes("naradi"))).toBe(true);
  });

  test("psaní na zavřeném spouštěči otevře seznam a filtruje (jako dřív pole filtru)", async ({ page }) => {
    const button = trigger(page);
    await button.focus();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.type("nara");
    await expect(listbox(page)).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("combobox", { name: "Skupina… – hledat" })).toHaveValue("nara");
    const options = listbox(page).getByRole("option");
    await expect(options.first()).toBeVisible();
    const labels = await options.allInnerTexts();
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(fold(label)).toContain("nara");
  });

  test("ArrowDown a Enter vybere volbu, URL zůstane jako dnes (filtr skupiny URL nemění)", async ({ page }) => {
    const urlBefore = page.url();
    await trigger(page).click();
    await page.keyboard.type("nara");
    await expect(listbox(page).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("ArrowDown");
    const highlighted = listbox(page).locator('[role="option"][aria-selected="true"]');
    await expect(highlighted).toHaveCount(1);
    const label = (await highlighted.innerText()).trim();
    await page.keyboard.press("Enter");

    await expect(listbox(page)).toBeHidden();
    await expect(trigger(page)).toHaveText(label);
    // Filtr skupiny je dnes jen stav na klientovi: výběr nepřidá ani nezmění žádný parametr URL.
    expect(page.url()).toBe(urlBefore);
    // Řádky tabulky jsou vyfiltrované na vybranou skupinu (výchozí pohled je tabulka).
    // Kategorie je 6. buňka řádku (za zaškrtávátkem, názvem, inv. číslem, značkou a sériovým číslem);
    // při přestavbě tabulky (vlna 1) upravit jen tento selektor.
    const categoryCells = page.locator("table tbody tr td:nth-child(6)");
    await expect(categoryCells.first()).toBeVisible();
    for (const text of await categoryCells.allInnerTexts()) expect(text.trim()).toBe(label);
  });

  test("Escape zavře seznam a fokus se vrátí na spouštěč", async ({ page }) => {
    const button = trigger(page);
    await button.click();
    await expect(listbox(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(listbox(page)).toBeHidden();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("fokus z klávesnice má viditelný obrys, který není červený", async ({ page }) => {
    const button = trigger(page);
    await button.focus();
    // Fokus z klávesnice (Tab a zpět), aby platilo :focus-visible.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(button).toBeFocused();
    const outline = await button.evaluate((el) => {
      const style = getComputedStyle(el);
      return { color: style.outlineColor, style: style.outlineStyle, width: style.outlineWidth };
    });
    expect(outline.style).toBe("solid");
    expect(outline.width).toBe("2px");
    expect(outline.color).not.toBe(PRIMARY_RED);
  });
});

test.describe("Select – povinný výběr", () => {
  /**
   * Formulář přiřazení držitele na detailu položky skladem (EquipmentAssignClient, Select s `required`).
   * Tlačítko Přiřadit je při prázdném výběru neaktivní, pokus o odeslání proto vyvolá `requestSubmit()`
   * (stejná validace jako odeslání Enterem). Prázdný povinný výběr odeslání zastaví, takže se nic neuloží;
   * test nakonec formulář zavře tlačítkem Zrušit.
   */
  const STOCK_LIST_URL = "/equipment?scope=all&no_holder=1";
  const REQUIRED_MESSAGE = "Vyberte položku ze seznamu.";
  /** Kolik položek bez držitele nejvýš projít, než se najde položka ve stavu Skladem. */
  const MAX_CANDIDATES = 15;

  test("odeslání bez výběru ukáže hlášku a fokus přejde na spouštěč", async ({ page }) => {
    await page.goto(STOCK_LIST_URL);
    const hrefs = await page
      .locator('table tbody a[href^="/equipment/"]')
      .evaluateAll((links) =>
        Array.from(new Set(links.map((a) => a.getAttribute("href") ?? "").filter((h) => /^\/equipment\/\d+$/.test(h)))),
      );

    let found = false;
    for (const href of hrefs.slice(0, MAX_CANDIDATES)) {
      await page.goto(href);
      const open = page.getByRole("button", { name: "Přiřadit držiteli", exact: true });
      if ((await open.count()) === 0) continue;
      await open.click();
      found = true;
      break;
    }
    test.skip(!found, "Na kopii DB není mezi položkami bez držitele žádná ve stavu Skladem.");

    const trigger = page.getByRole("combobox", { name: /^Držitel/ });
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveText("Vyberte uživatele");
    await expect(page.getByRole("button", { name: "Přiřadit", exact: true })).toBeDisabled();

    const urlBefore = page.url();
    await trigger.evaluate((el) => el.closest("form")?.requestSubmit());

    await expect(page.getByRole("alert").filter({ hasText: REQUIRED_MESSAGE })).toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-invalid", "true");
    expect(page.url()).toBe(urlBefore);

    // Nic se neuložilo; formulář zavřít, data zůstávají beze změny.
    await page.getByRole("button", { name: "Zrušit", exact: true }).click();
    await expect(trigger).toBeHidden();
  });
});

test.describe("Veřejná stránka požadavku: čitelnost ve světlém i tmavém režimu", () => {
  /**
   * Stránka je mimo layout modulu. Její pozadí a texty (bg-gray-50, bg-white, text-gray-*) přepíná globals.css
   * podle tmavého režimu; obal tématu (jako celý modul, R25) nekreslí vlastní pozadí a tokeny sady
   * následují režim. Kontroluje se čitelnost: kontrast textu nadpisu a nativního pole vůči skutečnému
   * pozadí (WCAG ≥ 4,5 : 1) a pozadí spouštěče Selectu podle režimu. Režim se nastaví přes uložené téma
   * next-themes (klíč integraf-theme) jen v kontextu testu.
   */
  const PUBLIC_URL = "/public/equipment-request";
  const MIN_CONTRAST = 4.5;

  /**
   * Kontrast barvy textu prvku vůči jeho skutečnému pozadí (průhledné vrstvy předků složené až po <html>)
   * a světlost pozadí. Barvy převádí canvas, takže projdou i oklch()/color-mix() z globals.css.
   */
  const measure = (locator: Locator) =>
    locator.evaluate((el) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const toRgba = (color: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000";
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const over = (top: [number, number, number, number], base: [number, number, number]) =>
        [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])) as [number, number, number];
      const chain: Element[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) chain.unshift(node);
      // Báze pod úplně průhlednými předky: v tmavém režimu tmavá (--background z .dark, jinak tmavá šedá),
      // aby regrese v tmavém režimu nemohla projít proti falešně bílému pozadí; ve světlém bílá.
      let background: [number, number, number] = [255, 255, 255];
      if (document.documentElement.classList.contains("dark")) {
        const themed = toRgba(getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "transparent");
        background = themed[3] > 0 ? over(themed, [18, 18, 18]) : [18, 18, 18];
      }
      for (const node of chain) background = over(toRgba(getComputedStyle(node).backgroundColor), background);
      const text = over(toRgba(getComputedStyle(el).color), background);
      const luminance = ([r, g, b]: [number, number, number]) => {
        const lin = (v: number) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };
      const [hi, lo] = [luminance(text), luminance(background)].sort((a, b) => b - a);
      return { contrast: (hi + 0.05) / (lo + 0.05), backgroundLuminance: luminance(background) };
    });

  for (const mode of ["dark", "light"] as const) {
    test(`${mode === "dark" ? "tmavý" : "světlý"} režim: nadpis a pole jsou čitelné, spouštěč Selectu ladí s režimem`, async ({
      page,
    }) => {
      await page.addInitScript((theme) => window.localStorage.setItem("integraf-theme", theme), mode);
      await page.goto(PUBLIC_URL);
      if (mode === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

      const wrapper = page.locator('[data-module="majetek"]');
      await expect(wrapper).toHaveCount(1);
      await expect(wrapper).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

      // Stránka má dva h1 (hlavička veřejného webu a nadpis formuláře): měří se nadpis formuláře.
      const heading = await measure(page.getByRole("heading", { level: 1, name: "Požadavek na techniku", exact: true }));
      expect(heading.contrast, `kontrast nadpisu ${heading.contrast.toFixed(2)}`).toBeGreaterThanOrEqual(MIN_CONTRAST);

      const input = page.locator("form input:visible").first();
      await expect(input).toBeVisible();
      await input.fill("Kontrola kontrastu");
      const field = await measure(input);
      expect(field.contrast, `kontrast textu pole ${field.contrast.toFixed(2)}`).toBeGreaterThanOrEqual(MIN_CONTRAST);

      const trigger = await measure(page.getByRole("combobox", { name: "Priorita" }));
      if (mode === "dark") expect(trigger.backgroundLuminance, "pozadí spouštěče má být tmavé").toBeLessThan(0.2);
      else expect(trigger.backgroundLuminance, "pozadí spouštěče má být světlé").toBeGreaterThan(0.8);
      expect(trigger.contrast, `kontrast spouštěče ${trigger.contrast.toFixed(2)}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
    });
  }
});

test.describe("Terénní obrazovky (paleta B): světlé i v tmavém režimu, modrá akce, dotykové cíle", () => {
  /**
   * Task 12: Sken, Přesun a /q/[code] nesou data-module-variant="teren". Ověřuje se v tmavém režimu IGIS
   * (nejhorší případ): terén má světlou plochu a tmavý text, hlavní tlačítko je modré #0054B3, hlavička má
   * červený proužek značky, vstupy mají písmo 16 px (iOS nepřibližuje) a každý odkaz / tlačítko terénu
   * je vysoké aspoň 44 px. /q se testuje s vymyšleným kódem (jen čte, nic nezakládá).
   */
  const SCREENS = [
    { url: "/equipment/scan", primary: "OK", input: "#scan-manual" },
    { url: "/equipment/presun", primary: "Najít", input: "#presun-code" },
    { url: "/q/SNIMEK-NEEXISTUJE", primary: "Přejít do Majetku", input: null },
  ] as const;

  for (const screen of SCREENS) {
    test(`${screen.url} v tmavém režimu`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => window.localStorage.setItem("integraf-theme", "dark"));
      await page.goto(screen.url);
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);

      const terrain = page.locator('[data-module="majetek"] [data-module-variant="teren"], [data-module="majetek"][data-module-variant="teren"]');
      await expect(terrain).toHaveCount(1);
      await expect(terrain).toHaveCSS("background-color", "rgb(253, 249, 250)");
      await expect(terrain).toHaveCSS("color", "rgb(35, 31, 32)");
      await expect(terrain.locator("[data-terrain-stripe]")).toHaveCSS("background-color", PRIMARY_RED);

      const primary = terrain.getByRole(screen.url.startsWith("/q/") ? "link" : "button", { name: screen.primary, exact: true });
      await expect(primary).toHaveCSS("background-color", "rgb(0, 84, 179)");

      if (screen.input) await expect(page.locator(screen.input)).toHaveCSS("font-size", "16px");

      const targets = terrain.locator("a:visible, button:visible");
      const count = await targets.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const box = await targets.nth(i).boundingBox();
        const name = (await targets.nth(i).getAttribute("aria-label")) ?? (await targets.nth(i).innerText());
        expect(box?.height ?? 0, `dotykový cíl „${name.trim()}“`).toBeGreaterThanOrEqual(44);
      }
    });
  }
});

test.describe("DateInput", () => {
  /** Formulář přidání položky; pole „Datum pořízení“ (id eq-date, max = dnešek). */
  const ADD_URL = "/equipment/add";
  const INVALID_MESSAGE = "Zadejte datum ve tvaru 1. 10. 2026.";

  /** ISO → český zápis (nezávisle na kódu modulu). */
  const czFromIso = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return `${d}. ${m}. ${y}`;
  };
  /** ISO den předem (v UTC, bez posunu přes letní čas). */
  const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  test.beforeEach(async ({ page }) => {
    await page.goto(ADD_URL);
  });

  const field = (page: Page) => page.locator("#eq-date");
  const wrapper = (page: Page) => page.locator("[data-date-input]").filter({ has: page.locator("#eq-date") });
  const calendarButton = (page: Page) => wrapper(page).getByRole("button", { name: "Otevřít kalendář" });
  const calendar = (page: Page) => page.getByRole("dialog", { name: "Kalendář" });

  test("zápis „1.10.2026“ a Tab ukáže „1. 10. 2026“", async ({ page }) => {
    await field(page).fill("1.10.2026");
    await page.keyboard.press("Tab");
    await expect(field(page)).toHaveValue("1. 10. 2026");
    await expect(field(page)).not.toHaveAttribute("aria-invalid", "true");
  });

  test("kalendář má pondělí jako první sloupec a výběr dne zapíše datum", async ({ page }) => {
    await calendarButton(page).click();
    await expect(calendar(page)).toBeVisible();
    const firstWeekday = calendar(page).getByRole("columnheader").first();
    await expect(firstWeekday).toHaveAttribute("aria-label", "pondělí");
    await expect(firstWeekday).toHaveText("po");

    // Dnešek je vždy povolený (max = dnešek).
    const todayCell = calendar(page).locator("td[data-today]");
    const iso = await todayCell.getAttribute("data-day");
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await todayCell.getByRole("button").click();

    await expect(calendar(page)).toBeHidden();
    await expect(field(page)).toHaveValue(czFromIso(iso!));
    await expect(field(page)).toBeFocused();
  });

  test("z klávesnice: šipka dolů otevře kalendář, šipky a Enter vyberou den, Escape zavře", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.press("ArrowDown");
    await expect(calendar(page)).toBeVisible();
    const todayIso = await calendar(page).locator("td[data-today]").getAttribute("data-day");
    // Fokus je na dnešku (nic není vybrané); šipka vlevo přejde na včerejšek.
    await expect(calendar(page).locator("td[data-today] button")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await expect(calendar(page)).toBeHidden();
    await expect(field(page)).toHaveValue(czFromIso(dayBefore(todayIso!)));
    await expect(field(page)).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(calendar(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(calendar(page)).toBeHidden();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue(czFromIso(dayBefore(todayIso!)));
  });

  test("neplatný zápis ukáže chybu u pole a formulář se neodešle", async ({ page }) => {
    await field(page).fill("31.2.2026");
    await page.keyboard.press("Tab");
    await expect(field(page)).toHaveAttribute("aria-invalid", "true");
    await expect(wrapper(page).getByRole("alert")).toHaveText(INVALID_MESSAGE);
    await expect(field(page)).toHaveValue("31.2.2026");

    await page.getByRole("button", { name: /^Zařadit/ }).click();
    await expect(page).toHaveURL(/\/equipment\/add(\?|$)/);
    await expect(field(page)).toHaveAttribute("aria-invalid", "true");
  });

  test("fokus z klávesnice na poli a tlačítku kalendáře není červený", async ({ page }) => {
    const outlineOf = (locator: Locator) =>
      locator.evaluate((node) => {
        const style = getComputedStyle(node);
        return { color: style.outlineColor, style: style.outlineStyle, width: style.outlineWidth };
      });
    const expectFocusRing = (outline: { color: string; style: string; width: string }) => {
      expect(outline.style).toBe("solid");
      expect(outline.width).toBe("2px");
      expect(outline.color).not.toBe(PRIMARY_RED);
    };

    // Fokus z klávesnice (Tab), aby platilo :focus-visible.
    await field(page).focus();
    await page.keyboard.press("Tab");
    await expect(calendarButton(page)).toBeFocused();
    expectFocusRing(await outlineOf(calendarButton(page)));
    await page.keyboard.press("Shift+Tab");
    await expect(field(page)).toBeFocused();
    expectFocusRing(await outlineOf(field(page)));
  });
});

test.describe("Formulář: přilepená lišta akcí nezakryje pole s fokusem (WCAG 2.2, 2.4.11)", () => {
  const ADD_URL = "/equipment/add";

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 600 });
    await page.goto(ADD_URL);
    await expect(page.locator("[data-form-actions]")).toBeVisible();
  });

  const bar = (page: Page) => page.locator("[data-form-actions]");

  /** Posune stránku tak, aby pole `selector` leželo celé pod přilepenou lištou (výchozí stav pro test). */
  const scrollUnderBar = (page: Page, selector: string) =>
    page.evaluate((sel) => {
      const el = document.querySelector<HTMLElement>(sel)!;
      const actions = document.querySelector<HTMLElement>("[data-form-actions]")!;
      const target = el.getBoundingClientRect();
      const strip = actions.getBoundingClientRect();
      // Spodní hrana pole 8 px nad spodní hranou lišty (lišta je přilepená ke spodku okna).
      window.scrollBy(0, target.bottom - (strip.bottom - 8));
    }, selector);

  /** Pole leží celé nad horní hranou lišty. */
  const expectAboveBar = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    const strip = await bar(page).boundingBox();
    expect(box).not.toBeNull();
    expect(strip).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(strip!.y);
  };

  /** Pole je pod lištou (kontrola, že test opravdu začíná ze zakrytého stavu). */
  const expectUnderBar = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    const strip = await bar(page).boundingBox();
    expect(box!.y + box!.height).toBeGreaterThan(strip!.y);
  };

  test("Tab na „Poznámky“ posune pole nad lištu", async ({ page }) => {
    // Fokus na předchozí pole bez posunu stránky, pak „Poznámky“ schovat pod lištu a přejít na ně Tabem.
    await page.locator("#eq-description").evaluate((node) => (node as HTMLElement).focus({ preventScroll: true }));
    await scrollUnderBar(page, "#eq-notes");
    await expectUnderBar(page, "#eq-notes");

    await page.keyboard.press("Tab");
    await expect(page.locator("#eq-notes")).toBeFocused();
    await expectAboveBar(page, "#eq-notes");
  });

  test("fokus z DateInput onInvalid (neplatná „Záruka do“ při odeslání) skončí nad lištou", async ({ page }) => {
    const warranty = page.locator("#eq-warranty");
    await warranty.fill("31.2.2026");
    await page.keyboard.press("Tab");
    await expect(warranty).toHaveAttribute("aria-invalid", "true");

    await scrollUnderBar(page, "#eq-warranty");
    await expectUnderBar(page, "#eq-warranty");
    await bar(page).getByRole("button", { name: /^Zařadit/ }).click();

    await expect(warranty).toBeFocused();
    await expect(page).toHaveURL(/\/equipment\/add(\?|$)/);
    await expectAboveBar(page, "#eq-warranty");
  });
});

test.describe("Snímky", () => {
  /**
   * Snímkovací běh pro vizuální ověření redesignu (po každé vlně ho controller ukáže Vojtovi).
   *
   *   MAJETEK_SNIMKY_DIR=/cesta/mimo/repozitar MAJETEK_SNIMKY_VLNA=0 PLAYWRIGHT_BASE_URL=… \
   *     MAJETEK_E2E_USER=… MAJETEK_E2E_PASS=… npx playwright test e2e/majetek-ui.spec.ts -g "snímky modulu"
   *
   * - `MAJETEK_SNIMKY_DIR` je povinný; bez něj se blok přeskočí (běžný e2e běh zůstane rychlý). Složka musí
   *   ležet mimo repozitář: snímky ukazují data z kopie DB a repozitář je veřejný.
   * - `MAJETEK_SNIMKY_VLNA` (0–3, výchozí 0) vybere trasy s vlnou ≤ N podle mapy stránek; `0` = všechny trasy
   *   (ve vlně 0 má nové téma už každá stránka modulu).
   * - Výstup: `<dir>/<vlna>/<trasa>-<svetly|tmavy>-<1366|1920|390>.png`, celé stránky (`fullPage`); stránka vyšší
   *   než `MAX_VYSKA_SNIMKU` (3000 px) se ořízne shora na tuto výšku a log to uvede.
   *   Každá trasa světle i tmavě na 1366 a 1920; terénní trasy navíc na 390, jen světle.
   *   Na začátku se smažou staré PNG v `<dir>/<vlna>/` (jen tam a jen PNG), aby přeskočená trasa nenechala
   *   starý snímek.
   * - Kontrolní snímek `/vyroba` (světle i tmavě) ukazuje, že se jiný modul nezměnil; přesměrování jinam je chyba.
   * - Ověří, že `[data-module="majetek"]` je na každé trase modulu (kromě tras s `bezObaluModulu`) a na `/vyroba`
   *   není (měkké ověření, aby vznikly všechny snímky; test pak selže souhrnně). Trasa se `stav` se vyfotí,
   *   jen když stránka opravdu ukazuje čekaný pohled (např. vybranou záložku).
   * - Id do dynamických tras se berou za běhu z aplikace (první odkaz seznamu, detail, API pro čtení).
   *   Když data chybí, trasa se přeskočí s důvodem v logu. Test nic nezakládá ani nemění.
   * - Režim přes uložené téma next-themes (klíč `integraf-theme`) a `colorScheme` kontextu; `window.print`
   *   je v testu vypnutý (protokoly se po načtení samy tisknou).
   */
  // Přeskočí se jen nenastavená proměnná; prázdná nebo jen mezery je chyba (test ji odmítne, nic nesmaže).
  test.skip(process.env.MAJETEK_SNIMKY_DIR === undefined, "Snímky jen s MAJETEK_SNIMKY_DIR (složka mimo repozitář).");

  type Tema = "light" | "dark";
  const TEMA_NAZEV: Record<Tema, string> = { light: "svetly", dark: "tmavy" };
  const SIRKY = [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ] as const;
  const SIRKA_TEREN = { width: 390, height: 844 } as const;
  /**
   * Nejvyšší výška snímku v px. Delší stránky (např. seznam s tisíci řádky) se oříznou shora na tuto výšku,
   * jinak by snímek měl desítky tisíc px a nešel by číst.
   */
  const MAX_VYSKA_SNIMKU = 3000;

  /** Id pro dynamické trasy, zjištěná za běhu z aplikace. */
  type Ids = {
    itemId?: number;
    /** QR kód položky `qrItemId` (/q/<kód> přesměruje na její kartu). */
    qrCode?: string;
    qrItemId?: number;
    roomId?: number;
    campaignId?: number;
    /** Inventura skupiny z inventarizace (jen takovou stránka inventura/[id] zobrazí). */
    inventoryId?: number;
    predaniHref?: string;
    vraceniHref?: string;
    presunMistnostiHref?: string;
  };

  type Trasa = {
    /** Název souboru snímku. */
    slug: string;
    /** Vlna redesignu podle mapy stránek. */
    vlna: 1 | 2 | 3;
    /** Terénní obrazovka: navíc snímek na 390 px, jen světle. */
    teren?: boolean;
    /** Adresa; `null` = data chybí a trasa se přeskočí s důvodem `chybi`. */
    url: string | ((ids: Ids) => string | null);
    chybi?: string;
    /** Očekávaná cesta po načtení (výchozí = cesta z `url`); jiná cesta = přesměrování, trasa se přeskočí. */
    cesta?: (ids: Ids) => string;
    /**
     * Stav, který musí stránka ukázat, než se vyfotí (např. vybraná záložka). Když chybí (oprávnění vrátilo
     * jiný pohled), test měkce selže a snímek se nepořídí, aby jiný pohled nevznikl pod tímto názvem.
     */
    stav?: { popis: string; locator: (page: Page) => Locator };
    /**
     * Stránka zatím leží mimo layout modulu a nemá obal `[data-module="majetek"]`: jeho kontrola se vypne.
     * Jen dočasně pro vlnu 0–1; kdo stránku přestaví do tématu modulu, příznak odstraní.
     */
    bezObaluModulu?: boolean;
  };

  const SETTINGS_SUB = ["numbering", "categories", "labels", "notifications", "access", "ceny", "prevzeti", "data-prep", "qr-pool"];

  /** Trasy modulu podle mapy stránek (common-context.md, „Mapa stránek“). */
  const ROUTES: Trasa[] = [
    // Vlna 1 — denní práce
    { slug: "equipment", vlna: 1, url: "/equipment" },
    { slug: "equipment-vse", vlna: 1, url: "/equipment?scope=all" },
    {
      slug: "equipment-pozadavky",
      vlna: 1,
      url: REQUESTS_HREF,
      // Navigace modulu označí Požadavky (Pohyby) jen uživateli, který záložku Požadavky opravdu vidí.
      stav: {
        popis: "aktivní odkaz Požadavky v navigaci modulu",
        locator: (page) => page.locator(`[data-module="majetek"] nav a[aria-current="page"][href="${REQUESTS_HREF}"]`),
      },
    },
    {
      slug: "equipment-skladem",
      vlna: 1,
      url: SKLADEM_HREF,
      stav: {
        popis: "aktivní odkaz Skladem v podnavigaci Evidence",
        locator: (page) =>
          page.locator(`[data-module="majetek"] nav a[aria-current="page"][href="${SKLADEM_HREF}"]`),
      },
    },
    { slug: "equipment-id", vlna: 1, url: (ids) => (ids.itemId ? `/equipment/${ids.itemId}` : null), chybi: "žádná položka v seznamu" },
    { slug: "equipment-add", vlna: 1, url: "/equipment/add" },
    {
      slug: "equipment-id-edit",
      vlna: 1,
      url: (ids) => (ids.itemId ? `/equipment/${ids.itemId}/edit` : null),
      chybi: "žádná položka v seznamu",
    },
    { slug: "equipment-rooms", vlna: 1, url: "/equipment/rooms" },
    {
      slug: "equipment-rooms-id",
      vlna: 1,
      url: (ids) => (ids.roomId ? `/equipment/rooms/${ids.roomId}` : null),
      chybi: "žádná místnost v seznamu místností",
    },
    { slug: "equipment-plan", vlna: 1, url: "/equipment/plan" },
    // Vlna 2 — pohyby a inventura
    { slug: "equipment-prirazeni", vlna: 2, url: "/equipment/prirazeni" },
    { slug: "equipment-presun", vlna: 2, teren: true, url: "/equipment/presun" },
    { slug: "equipment-scan", vlna: 2, teren: true, url: "/equipment/scan" },
    {
      // Kontrola přesměrování: QR kód položky otevře její kartu (decideQrLanding → redirect na /equipment/<id>).
      // Snímek je proto karta položky, ne terénní obrazovka /q (ta je v trase q-neznamy-kod).
      slug: "q-code",
      vlna: 2,
      url: (ids) => (ids.qrCode ? `/q/${encodeURIComponent(ids.qrCode)}` : null),
      chybi: "žádná položka s QR kódem",
      cesta: (ids) => `/equipment/${ids.qrItemId}`,
    },
    {
      // Vlastní terénní obrazovka /q: vymyšlený kód, který v evidenci není → hláška „Kód nebyl nalezen“.
      // Jen čte (resolveScanCode), nic nezakládá.
      slug: "q-neznamy-kod",
      vlna: 2,
      teren: true,
      url: "/q/SNIMEK-NEEXISTUJE",
      stav: {
        popis: "hláška „Kód nebyl nalezen“",
        locator: (page) => page.getByText("Kód nebyl nalezen", { exact: true }),
      },
      // Stránka /q leží mimo layout modulu (app/(dashboard)/q); obal [data-module="majetek"]
      // s variantou terénu si od Tasku 12 nese sama, kontrola obalu proto platí i tady.
    },
    {
      slug: "equipment-protokol-predani",
      vlna: 2,
      url: (ids) => ids.predaniHref ?? null,
      chybi: "na stránce Přiřazení není žádný předávací protokol",
    },
    {
      slug: "equipment-protokol-vraceni",
      vlna: 2,
      url: (ids) => ids.vraceniHref ?? null,
      chybi: "na stránce Přiřazení není žádný protokol o vrácení",
    },
    {
      slug: "equipment-protokol-presun-mistnosti",
      vlna: 2,
      url: (ids) => ids.presunMistnostiHref ?? null,
      chybi: "žádná z prvních položek nemá přesun s protokolem",
    },
    { slug: "equipment-inventura", vlna: 2, url: "/equipment/inventura" },
    {
      slug: "equipment-inventura-id",
      vlna: 2,
      // Terénní jsou jen panely InventoryFieldClient a RoomsPanel; ty tvoří celou stránku inventury skupiny.
      teren: true,
      url: (ids) => (ids.inventoryId ? `/equipment/inventura/${ids.inventoryId}` : null),
      chybi: "žádná inventura skupiny z inventarizace",
    },
    { slug: "equipment-inventarizace", vlna: 2, url: "/equipment/inventarizace" },
    {
      slug: "equipment-inventarizace-id",
      vlna: 2,
      url: (ids) => (ids.campaignId ? `/equipment/inventarizace/${ids.campaignId}` : null),
      chybi: "žádná inventarizace v seznamu",
    },
    // Vlna 3 — nastavení, import, reporty, veřejná stránka
    { slug: "equipment-settings", vlna: 3, url: "/equipment/settings" },
    ...SETTINGS_SUB.map((sub): Trasa => ({ slug: `equipment-settings-${sub}`, vlna: 3, url: `/equipment/settings/${sub}` })),
    { slug: "equipment-import", vlna: 3, url: "/equipment/import" },
    { slug: "equipment-reporty", vlna: 3, url: "/equipment/reporty" },
    { slug: "public-equipment-request", vlna: 3, url: "/public/equipment-request" },
  ];

  /** Kontrolní trasa jiného modulu: nesmí nést obal Majetku. */
  const KONTROLA = { slug: "kontrola-vyroba", url: "/vyroba" } as const;

  const log = (msg: string) => console.log(`[snímky] ${msg}`);

  /** Zakázané kořeny pro složku snímků: tento repozitář (worktree) a hlavní složka aplikace. */
  const ZAKAZANE_KORENY = [path.resolve(__dirname, ".."), path.join(os.homedir(), "Desktop", "IG", "appintegraf")];

  /** MAJETEK_SNIMKY_VLNA: celé číslo 0–3, výchozí 0. */
  function snimkyVlna(): number {
    const raw = process.env.MAJETEK_SNIMKY_VLNA ?? "0";
    const n = Number(raw);
    if (!/^[0-3]$/.test(raw.trim()) || !Number.isInteger(n)) {
      throw new Error(`MAJETEK_SNIMKY_VLNA musí být 0–3 (je „${raw}“).`);
    }
    return n;
  }

  /** Trasy s vlnou ≤ N; N = 0 znamená všechny trasy. */
  const vybratTrasy = (n: number) => (n === 0 ? ROUTES : ROUTES.filter((r) => r.vlna <= n));

  /** Počká na klid sítě, písma a dva snímky vykreslení (po načtení i po změně šířky). */
  async function ustalit(page: Page): Promise<void> {
    try {
      await page.waitForLoadState("networkidle", { timeout: 15_000 });
    } catch {
      log(`${new URL(page.url()).pathname}: síť se do 15 s neuklidnila, snímek se pořídí i tak`);
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
  }

  /** Kontext s uloženou session a daným režimem. */
  async function kontextSTematem(browser: Browser, baseURL: string, storageState: string, tema: Tema) {
    const context = await browser.newContext({ baseURL, storageState, colorScheme: tema, viewport: SIRKY[0] });
    await context.addInitScript((t) => {
      try {
        window.localStorage.setItem("integraf-theme", t);
      } catch {
        // about:blank a podobné stránky localStorage nemají.
      }
      // Protokoly volají po načtení window.print(); v testu se nic netiskne.
      window.print = () => {};
    }, tema);
    return context;
  }

  /** Odkazy (cesta + query) na stránce `url`, které odpovídají vzoru; bez duplicit, v pořadí na stránce. */
  async function odkazy(page: Page, url: string, vzor: RegExp): Promise<string[]> {
    await page.goto(url);
    await ustalit(page);
    const hrefs = await page.locator("a[href]").evaluateAll((links) =>
      links.map((a) => {
        const u = new URL((a as HTMLAnchorElement).href, window.location.href);
        return u.origin === window.location.origin ? u.pathname + u.search : "";
      }),
    );
    return Array.from(new Set(hrefs.filter((h) => vzor.test(h))));
  }

  const idZ = (href: string | undefined) => (href ? Number(href.match(/(\d+)$/)?.[1]) : undefined);

  /** Zjistí id pro dynamické trasy jen čtením (seznamy, detail, GET API). */
  async function zjistitIds(page: Page, potreba: Set<string>): Promise<Ids> {
    const ids: Ids = {};
    const chce = (...slugs: string[]) => slugs.some((s) => potreba.has(s));

    if (chce("equipment-id", "equipment-id-edit", "q-code", "equipment-protokol-presun-mistnosti")) {
      let polozky = await odkazy(page, "/equipment?scope=all", /^\/equipment\/\d+$/);
      if (polozky.length === 0) polozky = await odkazy(page, "/equipment", /^\/equipment\/\d+$/);
      ids.itemId = idZ(polozky[0]);
      // QR kód a přesun s protokolem: projít prvních pár položek přes GET /api/equipment/<id>.
      for (const href of polozky.slice(0, 15)) {
        if (ids.qrCode && ids.presunMistnostiHref) break;
        const id = idZ(href)!;
        const res = await page.request.get(`/api/equipment/${id}`);
        if (!res.ok()) continue;
        const item = (await res.json()) as { qr_code?: string | null; location_history?: unknown[] };
        if (!ids.qrCode && item.qr_code) {
          ids.qrCode = item.qr_code;
          ids.qrItemId = id;
        }
        if (!ids.presunMistnostiHref && chce("equipment-protokol-presun-mistnosti") && (item.location_history?.length ?? 0) > 0) {
          const protokoly = await odkazy(page, href, /^\/equipment\/protokol\/presun-mistnosti\?historyId=\d+$/);
          ids.presunMistnostiHref = protokoly[0];
        }
      }
    }

    if (chce("equipment-rooms-id")) {
      ids.roomId = idZ((await odkazy(page, "/equipment/rooms", /^\/equipment\/rooms\/\d+$/))[0]);
    }

    if (chce("equipment-protokol-predani", "equipment-protokol-vraceni")) {
      const protokoly = await odkazy(page, "/equipment/prirazeni", /^\/equipment\/protokol\/(predani|vraceni)\?assignmentId=\d+$/);
      ids.predaniHref = protokoly.find((h) => h.includes("/predani?"));
      ids.vraceniHref = protokoly.find((h) => h.includes("/vraceni?"));
    }

    if (chce("equipment-inventarizace-id", "equipment-inventura-id")) {
      const kampane = await odkazy(page, "/equipment/inventarizace", /^\/equipment\/inventarizace\/\d+$/);
      ids.campaignId = idZ(kampane[0]);
      if (chce("equipment-inventura-id")) {
        // Nejdřív „Moje inventury“, pak inventury skupin v prvních inventarizacích (nejnovější první).
        let inventury = await odkazy(page, "/equipment/inventura", /^\/equipment\/inventura\/\d+$/);
        for (const kampan of kampane.slice(0, 5)) {
          if (inventury.length > 0) break;
          inventury = await odkazy(page, kampan, /^\/equipment\/inventura\/\d+$/);
        }
        ids.inventoryId = idZ(inventury[0]);
      }
    }

    log(`zjištěná id: ${JSON.stringify(ids)}`);
    return ids;
  }

  test("snímky modulu", async ({ browser, majetekSession }, testInfo) => {
    test.setTimeout(45 * 60_000);
    const vlna = snimkyVlna();
    // Kontrola MAJETEK_SNIMKY_DIR, založení a ověření podsložky vlny (ne symlink, skutečná cesta = <dir>/<vlna>,
    // mimo repozitář) a teprve pak smazání starých PNG jen v ní, aby přeskočená trasa nenechala starý snímek.
    // Při jakékoli neshodě vyhodí chybu a nic nesmaže (lib/e2e/snimky-cesta.ts, test vedle).
    const snimkyDir = process.env.MAJETEK_SNIMKY_DIR ?? "";
    if (snimkyDir.trim() === "") {
      throw new Error("MAJETEK_SNIMKY_DIR je prázdná; zadejte cestu ke složce snímků mimo repozitář.");
    }
    const { outDir, smazano } = vycistitSlozkuVlny(snimkyDir, vlna, ZAKAZANE_KORENY);
    if (smazano > 0) log(`smazáno ${smazano} starých snímků v ${outDir}`);
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const trasy = vybratTrasy(vlna);
    log(`vlna ${vlna}: ${trasy.length} tras + kontrola /vyroba → ${outDir}`);

    let ids: Ids = {};
    const preskocene: string[] = [];
    let pocet = 0;

    /**
     * Načte trasu; vrátí false, když stránka přesměrovala jinam (trasa se přeskočí). U kontrolní trasy
     * (`kontrolni`) je přesměrování jinam chyba: bez ní by kontrola jiného modulu tiše nic neověřila.
     */
    const nacist = async (page: Page, slug: string, url: string, cesta: string, kontrolni = false): Promise<boolean> => {
      // Načíst vždy na první šířce (po terénním snímku na 390 by se stránka vykreslila úzká a pak roztahovala).
      await page.setViewportSize(SIRKY[0]);
      const response = await page.goto(url);
      await ustalit(page);
      const konec = new URL(page.url()).pathname;
      if (konec.startsWith("/login")) throw new Error(`${slug}: session propadla (přesměrování na /login).`);
      if (konec !== cesta && kontrolni) {
        throw new Error(`${slug}: kontrolní trasa ${url} přesměrovala na ${konec} (čekáno ${cesta}).`);
      }
      if (konec !== cesta) {
        log(`${slug}: přeskočeno, ${url} přesměrovalo na ${konec} (čekáno ${cesta}; oprávnění nebo data)`);
        preskocene.push(`${slug} (přesměrování na ${konec})`);
        return false;
      }
      expect.soft(response?.status() ?? 0, `${slug}: HTTP stav ${url}`).toBeLessThan(400);
      return true;
    };

    const vyfotit = async (page: Page, slug: string, tema: Tema, sirka: { width: number; height: number }) => {
      await page.setViewportSize(sirka);
      // Lišta akcí formuláře (`FormActions`) je `sticky bottom-0`; ve snímku celé stránky by se vykreslila tam,
      // kde byl spodek viewportu (uprostřed formuláře přes pole). Jen pro snímek ji dáme do toku na konec
      // formuláře, jak ji uživatel uvidí po odrolování dolů. Styl platí jen na této stránce do další navigace;
      // produktové CSS ani ostatní e2e testy (přilepená lišta, WCAG 2.4.11) se nemění. Před měřením výšky,
      // protože lišta v toku stránku prodlouží.
      await page.addStyleTag({ content: "[data-form-actions] { position: static !important; }" });
      await ustalit(page);
      const vyska = await page.evaluate(() =>
        Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0),
      );
      const oriznout = vyska > MAX_VYSKA_SNIMKU;
      if (oriznout) log(`${slug}: oříznuto na ${MAX_VYSKA_SNIMKU} px (výška ${vyska} px)`);
      await page.screenshot({
        path: path.join(outDir, `${slug}-${TEMA_NAZEV[tema]}-${sirka.width}.png`),
        // S výřezem zůstává fullPage: true, aby výřez mohl sahat pod viewport (Playwright ho ořízne na stránku).
        fullPage: true,
        ...(oriznout ? { clip: { x: 0, y: 0, width: sirka.width, height: MAX_VYSKA_SNIMKU } } : {}),
        animations: "disabled",
      });
      pocet++;
    };

    for (const tema of ["light", "dark"] as const) {
      const context = await kontextSTematem(browser, baseURL, majetekSession, tema);
      try {
        const page = await context.newPage();
        if (tema === "light") ids = await zjistitIds(page, new Set(trasy.map((t) => t.slug)));

        const overitTema = async () => {
          if (tema === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/);
          else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
        };

        for (const trasa of trasy) {
          const url = typeof trasa.url === "string" ? trasa.url : trasa.url(ids);
          if (url === null) {
            if (tema === "light") {
              log(`${trasa.slug}: přeskočeno, ${trasa.chybi ?? "chybí data"}`);
              preskocene.push(`${trasa.slug} (${trasa.chybi ?? "chybí data"})`);
            }
            continue;
          }
          const cesta = trasa.cesta ? trasa.cesta(ids) : new URL(url, baseURL).pathname;
          await test.step(`${trasa.slug} ${TEMA_NAZEV[tema]}`, async () => {
            if (!(await nacist(page, trasa.slug, url, cesta))) return;
            await overitTema();
            if (trasa.stav) {
              const stav = trasa.stav.locator(page);
              await expect.soft(stav, `${trasa.slug}: stránka má ukázat ${trasa.stav.popis}`).not.toHaveCount(0);
              if ((await stav.count()) === 0) {
                log(`${trasa.slug}: bez snímku, stránka neukazuje ${trasa.stav.popis} (oprávnění nebo data)`);
                preskocene.push(`${trasa.slug} (chybí ${trasa.stav.popis})`);
                return;
              }
            }
            if (trasa.bezObaluModulu) {
              if (tema === "light") log(`${trasa.slug}: kontrola obalu [data-module="majetek"] dočasně vypnutá (mimo layout modulu)`);
            } else {
              await expect
                .soft(page.locator('[data-module="majetek"]'), `${trasa.slug}: obal modulu [data-module="majetek"]`)
                .not.toHaveCount(0);
            }
            for (const sirka of SIRKY) await vyfotit(page, trasa.slug, tema, sirka);
            if (trasa.teren && tema === "light") await vyfotit(page, trasa.slug, tema, SIRKA_TEREN);
          });
        }

        await test.step(`${KONTROLA.slug} ${TEMA_NAZEV[tema]}`, async () => {
          await nacist(page, KONTROLA.slug, KONTROLA.url, KONTROLA.url, true);
          await overitTema();
          await expect
            .soft(page.locator('[data-module="majetek"]'), `${KONTROLA.slug}: jiný modul nesmí mít obal Majetku`)
            .toHaveCount(0);
          for (const sirka of SIRKY) await vyfotit(page, KONTROLA.slug, tema, sirka);
        });
      } finally {
        await context.close();
      }
    }

    log(`hotovo: ${pocet} snímků v ${outDir}`);
    if (preskocene.length > 0) log(`přeskočeno (${preskocene.length}): ${Array.from(new Set(preskocene)).join("; ")}`);
  });
});
