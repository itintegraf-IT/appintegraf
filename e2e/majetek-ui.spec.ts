import { expect, test, type Page } from "@playwright/test";

/**
 * Klávesnicové testy prvků sady modulu Majetek (redesign, vlna 0) a později snímky obrazovek.
 *
 * Spouští se proti lokální instanci nad kopií DB (ne proti produkci):
 *   PLAYWRIGHT_BASE_URL=http://127.0.0.1:3100 MAJETEK_E2E_USER=… MAJETEK_E2E_PASS=… \
 *     npx playwright test e2e/majetek-ui.spec.ts
 * Přihlašovací údaje jsou jen v proměnných prostředí, nikdy v repozitáři.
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

/**
 * Přihlášení přes /login (pole #username a #password z app/login/page.tsx) účtem z proměnných
 * MAJETEK_E2E_USER / MAJETEK_E2E_PASS. Účet nesmí mít zapnuté dvoufázové ověření.
 * Sdílený pomocník pro všechny bloky tohoto souboru (Select, DateInput, snímky).
 */
async function prihlasit(page: Page): Promise<void> {
  const user = process.env.MAJETEK_E2E_USER;
  const pass = process.env.MAJETEK_E2E_PASS;
  if (!user || !pass) {
    throw new Error("Chybí proměnné MAJETEK_E2E_USER a MAJETEK_E2E_PASS (účet pro e2e na kopii DB).");
  }
  await page.goto("/login");
  await page.locator("#username").fill(user);
  await page.locator("#password").fill(pass);
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

test.describe("Select", () => {
  /** Admin seznam vybavení se sloupcovými filtry (Kategorie → filtr „Skupina…“). */
  const LIST_URL = "/equipment?scope=all";

  test.beforeEach(async ({ page }) => {
    await prihlasit(page);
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
