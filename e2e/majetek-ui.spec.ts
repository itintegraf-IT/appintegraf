import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { test as base, expect, type Browser, type Page } from "@playwright/test";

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
