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

/** Zdroje, které nejsou přesunem (první zařazení do místnosti) — nemají protokol přesunu. */
const WITHOUT_PROTOCOL = new Set<string>([TRANSFER_SOURCE_IMPORT, TRANSFER_SOURCE_INVENTORY]);

/** Má řádek historie protokol přesunu? Ne u zařazení z původní evidence a z inventury. */
export function transferHasProtocol(source: string | null | undefined): boolean {
  return !WITHOUT_PROTOCOL.has(source ?? "");
}

export function transferSourceLabel(source: string | null | undefined): string {
  return (source && LABELS[source]) || "Jiné";
}
