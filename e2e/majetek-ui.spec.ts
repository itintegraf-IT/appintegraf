import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { test as base, expect, type Browser, type Locator, type Page } from "@playwright/test";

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
   * podle tmavého režimu; obal tématu (data-module-surface="none") jen nekreslí vlastní pozadí a tokeny sady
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

      const wrapper = page.locator('[data-module="majetek"][data-module-surface="none"]');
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
