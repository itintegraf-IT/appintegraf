/** Srozumitelný popis, jak se položka do místnosti dostala (sloupec `source` historie přesunů). */
const LABELS: Record<string, string> = {
  scan: "Sken",
  manual: "Ručně",
  bulk: "Hromadně",
  import: "Z původní evidence",
  inventory: "Inventura",
};

/** Řádek historie z úklidu dat (zařazení podle původní evidence) — nemá protokol přesunu. */
export const TRANSFER_SOURCE_IMPORT = "import";

/** Řádek historie z inventury (přesun do místnosti, kde byla položka nalezena). */
export const TRANSFER_SOURCE_INVENTORY = "inventory";

export function transferSourceLabel(source: string | null | undefined): string {
  return (source && LABELS[source]) || "Jiné";
}
