import { promises as fs } from "fs";
import { prisma } from "@/lib/db";

/** Globální výměna dat napříč moduly. */
const MODULE = "app";

export const EXCHANGE_FOLDER_KEYS = {
  input: "app_exchange_input_dir",
  output: "app_exchange_output_dir",
} as const;

/** Legacy klíče z první IML-only verze (fallback při čtení). */
const LEGACY_KEYS = {
  input: "iml_exchange_input_dir",
  output: "iml_exchange_output_dir",
} as const;

export type ExchangeFolderWhich = keyof typeof EXCHANGE_FOLDER_KEYS;

export type ExchangeFolderSettings = {
  inputDir: string;
  outputDir: string;
};

/** UNC / Windows share tvar: `\\server\…` nebo `//server/…`. */
export function looksLikeUncPath(path: string): boolean {
  return /^(\\\\|\/\/)[^\\/]+/.test(path.trim());
}

/**
 * Sjednotí lomítka podle platformy.
 * Windows: UNC `\\server\share\…` (nesmí spadnout na jeden `\`).
 * Linux/POSIX: ponechá `/mnt/…` (nesmí převést `/` → `\`).
 */
export function normalizeExchangePath(
  raw: unknown,
  platform: NodeJS.Platform = process.platform
): string {
  if (raw == null) return "";
  let s = String(raw).trim();
  if (!s) return "";

  if (platform === "win32") {
    s = s.replace(/\//g, "\\");

    // UNC: přesně dvě úvodní zpětná lomítka, bez trailing \
    if (/^\\{2,}/.test(s)) {
      s = "\\\\" + s.replace(/^\\+/, "");
      return s.replace(/\\+$/, "");
    }

    // lokální: trailing \ pryč (ponechat kořen disku C:\)
    if (/^[A-Za-z]:\\$/.test(s)) return s;
    return s.replace(/\\+$/, "");
  }

  // POSIX: sjednotit `\` → `/`, UNC-like `\\server\share` → nechat jako text
  // (testAccess to stejně odmítne), ale mount cesty `/mnt/…` zachovat.
  s = s.replace(/\\/g, "/");
  // zhustit vícenásobná lomítka kromě úmyslného síťového //server (které
  // stejně na Linuxu nefunguje přes fs — detekuje looksLikeUncPath)
  if (s.startsWith("//")) {
    // síťový zápis — jen ořez trailing
    return s.replace(/\/+$/, "") || "/";
  }
  // běžná absolutní / relativní cesta
  s = s.replace(/\/{2,}/g, "/");
  if (s === "/") return s;
  return s.replace(/\/+$/, "");
}

async function getSetting(key: string): Promise<string> {
  const row = await prisma.system_settings.findUnique({
    where: { setting_key: key },
    select: { setting_value: true },
  });
  return normalizeExchangePath(row?.setting_value);
}

export async function getExchangeFolderSettings(): Promise<ExchangeFolderSettings> {
  let [inputDir, outputDir] = await Promise.all([
    getSetting(EXCHANGE_FOLDER_KEYS.input),
    getSetting(EXCHANGE_FOLDER_KEYS.output),
  ]);
  if (!inputDir) inputDir = await getSetting(LEGACY_KEYS.input);
  if (!outputDir) outputDir = await getSetting(LEGACY_KEYS.output);
  return { inputDir, outputDir };
}

export async function saveExchangeFolderSettings(
  data: Partial<ExchangeFolderSettings>,
  updatedBy?: number
): Promise<ExchangeFolderSettings> {
  const upsert = async (key: string, value: string) => {
    await prisma.system_settings.upsert({
      where: { setting_key: key },
      create: {
        setting_key: key,
        setting_value: value,
        module: MODULE,
        updated_by: updatedBy ?? null,
      },
      update: {
        setting_value: value,
        module: MODULE,
        updated_by: updatedBy ?? null,
        updated_at: new Date(),
      },
    });
  };

  if (data.inputDir !== undefined) {
    await upsert(EXCHANGE_FOLDER_KEYS.input, normalizeExchangePath(data.inputDir));
  }
  if (data.outputDir !== undefined) {
    await upsert(EXCHANGE_FOLDER_KEYS.output, normalizeExchangePath(data.outputDir));
  }
  return getExchangeFolderSettings();
}

export function pathForWhich(
  settings: ExchangeFolderSettings,
  which: ExchangeFolderWhich
): string {
  return which === "input" ? settings.inputDir : settings.outputDir;
}

export type ExchangeFolderTestResult = {
  ok: boolean;
  which: ExchangeFolderWhich;
  path: string;
  entries: string[];
  error?: string;
  code?: string;
  pathJson?: string;
  hint?: string;
};

const UNC_ON_LINUX_HINT =
  "UNC cesty fungují jen na Windows. Na Linux serveru namountujte share (CIFS), např. //192.168.x.x/NewIgis → /mnt/newigis, a do nastavení zadejte POSIX cestu (/mnt/newigis/IN).";

function hintForError(code: string | undefined, path: string): string {
  if (code === "UNC_ON_LINUX") {
    return UNC_ON_LINUX_HINT;
  }
  const isUnc = looksLikeUncPath(path);
  if (code === "ENOENT") {
    if (process.platform !== "win32" && isUnc) {
      return UNC_ON_LINUX_HINT;
    }
    return [
      "ENOENT u UNC často neznamená chybějící práva (Everyone).",
      "Zkontrolujte: přesný hostname serveru, že podsložka opravdu existuje,",
      "a že Test-Path ze stejného PC jako npm run dev vrací True.",
      isUnc ? `Příklad: Test-Path '${path.replace(/'/g, "''")}'` : "",
      process.platform !== "win32"
        ? "Na Linuxu použijte cestu k CIFS mountu (např. /mnt/newigis/IN)."
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (code === "EACCES" || code === "EPERM") {
    return "Oprávnění procesu (účet Node/PM2) k složce nestačí — zkontrolujte mount options a ACL.";
  }
  return "Ověřte dostupnost cesty pod stejným uživatelem, pod kterým běží aplikace.";
}

/** Ověří read přístup (stat + readdir) a vypíše až 20 položek. */
export async function testExchangeFolderAccess(
  which: ExchangeFolderWhich
): Promise<ExchangeFolderTestResult> {
  const settings = await getExchangeFolderSettings();
  const path = normalizeExchangePath(pathForWhich(settings, which));
  if (!path) {
    return {
      ok: false,
      which,
      path: "",
      entries: [],
      error: "Cesta není nastavená. Nejdřív ji uložte.",
      hint: "Uložte cestu a teprve potom spusťte test.",
    };
  }

  const pathJson = JSON.stringify(path);

  if (process.platform !== "win32" && looksLikeUncPath(path)) {
    return {
      ok: false,
      which,
      path,
      entries: [],
      error: "UNC cesta na Linuxu není podporována (Node fs UNC neumí).",
      code: "UNC_ON_LINUX",
      pathJson,
      hint: hintForError("UNC_ON_LINUX", path),
    };
  }

  try {
    const st = await fs.stat(path);
    if (!st.isDirectory()) {
      return {
        ok: false,
        which,
        path,
        entries: [],
        error: "Cesta existuje, ale není to složka.",
        pathJson,
        hint: "Zadejte cestu ke složce, ne k souboru.",
      };
    }
    const all = await fs.readdir(path);
    const entries = all.slice(0, 20);
    return { ok: true, which, path, entries, pathJson };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    const code = err?.code;
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      which,
      path,
      entries: [],
      error: msg,
      code,
      pathJson,
      hint: hintForError(code, path),
    };
  }
}
