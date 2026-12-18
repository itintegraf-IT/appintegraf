/**
 * Migrace IML e-shopu (portál + notifikace nových produktů + související).
 * Spouští se při každém nasazení (deploy-server.sh). Opakované spuštění je bezpečné
 * (CREATE IF NOT EXISTS / ignorace duplicate column|key).
 * Nová e-shop SQL migrace = přidat ji na konec SQL_PATHS.
 * Použití: npm run db:iml-eshop-migrate
 */
import { readFileSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { createConnection } from "mysql2/promise";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const envPath = join(root, ".env");

const SQL_PATHS = [
  join(
    root,
    "prisma",
    "migrations",
    "20261211120000_iml_portal_eshop",
    "migration.sql"
  ),
  join(
    root,
    "prisma",
    "migrations",
    "20261216120000_iml_product_material_alternates.sql"
  ),
  join(
    root,
    "prisma",
    "migrations",
    "20261217120000_iml_portal_products_seen_at.sql"
  ),
  join(
    root,
    "prisma",
    "migrations",
    "20261217130000_iml_products_catalog_listed_at.sql"
  ),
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

function ignorableError(msg) {
  const s = String(msg).toLowerCase();
  return (
    s.includes("duplicate column") ||
    s.includes("duplicate key") ||
    s.includes("already exists") ||
    s.includes("duplicate entry")
  );
}

function labelOf(path) {
  const parts = path.replace(/\\/g, "/").split("/");
  const file = parts[parts.length - 1];
  if (file === "migration.sql") return parts[parts.length - 2];
  return file.replace(/\.sql$/, "");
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
  const conn = await createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
  });
  console.log(`Připojeno k ${cfg.host}:${cfg.port}/${cfg.database}`);

  for (const path of SQL_PATHS) {
    const name = labelOf(path);
    try {
      for (const stmt of statementsOf(path)) {
        try {
          await conn.query(stmt);
        } catch (e) {
          if (ignorableError(e.message)) {
            const preview = stmt.replace(/\s+/g, " ").slice(0, 60);
            console.log(`  Přeskočeno (už existuje): ${preview}…`);
            continue;
          }
          throw e;
        }
      }
      console.log(`OK: ${name}`);
    } catch (e) {
      console.error(`Chyba v ${name}: ${e.message}`);
      await conn.end();
      process.exit(1);
    }
  }

  await conn.end();
  console.log("Migrace IML e-shopu dokončeny.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
