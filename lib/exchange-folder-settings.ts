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

function normalizePath(raw: unknown): string {
  if (raw == null) return "";
  return String(raw).trim();
}

async function getSetting(key: string): Promise<string> {
  const row = await prisma.system_settings.findUnique({
    where: { setting_key: key },
    select: { setting_value: true },
  });
  return normalizePath(row?.setting_value);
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
    await upsert(EXCHANGE_FOLDER_KEYS.input, normalizePath(data.inputDir));
  }
  if (data.outputDir !== undefined) {
    await upsert(EXCHANGE_FOLDER_KEYS.output, normalizePath(data.outputDir));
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
};

/** Ověří read přístup a vypíše až 20 položek ze složky. */
export async function testExchangeFolderAccess(
  which: ExchangeFolderWhich
): Promise<ExchangeFolderTestResult> {
  const settings = await getExchangeFolderSettings();
  const path = pathForWhich(settings, which);
  if (!path) {
    return {
      ok: false,
      which,
      path: "",
      entries: [],
      error: "Cesta není nastavená. Nejdřív ji uložte.",
    };
  }

  try {
    await fs.access(path);
    const all = await fs.readdir(path);
    const entries = all.slice(0, 20);
    return { ok: true, which, path, entries };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      which,
      path,
      entries: [],
      error: msg,
    };
  }
}
