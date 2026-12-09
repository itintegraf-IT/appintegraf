/**
 * Migrace modulu Majetek, které se spouští při každém nasazení (deploy-server.sh).
 * Každý soubor v seznamu musí být idempotentní (kontrola přes information_schema),
 * opakované spuštění tedy nic nezmění. Nová migrace Majetku = přidat ji na konec seznamu.
 * Použití: npm run db:equipment-migrate
 */
import { readFileSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { createConnection } from "mysql2/promise";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const envPath = join(root, ".env");

const SQL_PATHS = [
  join(root, "prisma", "migrations", "20261003120000_equipment_label_printing", "migration.sql"),
  join(root, "prisma", "migrations", "20261207120000_equipment_inventory_v2", "migration.sql"),
  join(root, "prisma", "migrations", "20261209120000_equipment_baseline_fields", "migration.sql"),
];

function loadDatabaseUrl() {
  if (!existsSync(envPath)) {
    console.error("Chybí soubor .env v kořeni projektu.");
    process.exit(1);
  }
  const raw = readFileSync(envPath, "utf8");
  const m = raw.match(/^\s*DATABASE_URL\s*=\s*["']?([^'"#\n]+)["']?/m);
  if (!m) {
    console.error("V .env není DATABASE_URL.");
    process.exit(1);
  }
  return m[1].trim();
}

/** Heslo z URL; když nejde dekódovat (např. samotné „%“), použije se tak, jak je. */
function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseMysqlUrl(url) {
  try {
    const u = new URL(url.replace(/^mysql:\/\//, "http://"));
    const database = u.pathname.replace(/^\//, "").split("?")[0];
    return {
      host: u.hostname || "localhost",
      port: u.port ? Number(u.port) : 3306,
      user: decodeURIComponent(u.username || "root"),
      password: safeDecode(u.password || ""),
      database: database || "appintegraf",
    };
  } catch (e) {
    console.error("Neplatný DATABASE_URL:", e.message);
    process.exit(1);
  }
}

function statementsOf(path) {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => !/^\s*--/.test(line))
    .join("\n")
    .split(/;\s*\n/)
    .map((s) => s.trim().replace(/;$/, ""))
    .filter((s) => s.length > 0);
}

async function main() {
  for (const path of SQL_PATHS) {
    if (!existsSync(path)) {
      console.error("Nenalezen:", path);
      process.exit(1);
    }
  }

  const cfg = parseMysqlUrl(loadDatabaseUrl());
  // Jedno spojení: SET @… a PREPARE platí jen v rámci jedné relace.
  const conn = await createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
  });
  console.log(`Připojeno k ${cfg.host}:${cfg.port}/${cfg.database}`);

  for (const path of SQL_PATHS) {
    const name = path.split("/").slice(-2, -1)[0];
    try {
      for (const stmt of statementsOf(path)) await conn.query(stmt);
      console.log(`OK: ${name}`);
    } catch (e) {
      console.error(`Chyba v ${name}: ${e.message}`);
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log("Migrace Majetku dokončeny.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
