#!/usr/bin/env bash
# Nasazení aplikace na Linux server (produkce i test) – po git push.
# Spouštějte z kořene repozitáře na serveru, např.:
#   chmod +x scripts/deploy-server.sh
#   ./scripts/deploy-server.sh                             # produkce (main + PM2 appintegraf)
#   DEPLOY_BRANCH=test PM2_APP_NAME=appintegraf-test ./scripts/deploy-server.sh
#   ./scripts/deploy-server.sh --branch test --pm2-name appintegraf-test
#
# Vyžaduje: .env s DATABASE_URL, Node 20.x, PM2, oprávnění k git pull.
#
# Po stažení kódu ověří: aktuální větev = požadovaná, HEAD == origin/<větev>, čistý working tree.
#
# Přepínače:
#   --branch VĚTEV        větev k pull/build (výchozí: main, env DEPLOY_BRANCH)
#   --pm2-name JMÉNO      PM2 proces (výchozí: appintegraf, env PM2_APP_NAME)
#   --planovani-upgrade   spustí npm run db:planovani-upgrade (SQL změny plánování)
#   --apply-sql SOUBOR    spustí konkrétní SQL soubor z prisma/migrations/ přes mysql klienta
#                         (lze uvést víckrát). Vyžaduje .env s DATABASE_URL.
#                         Příklad: --apply-sql 20260420_auth_tokens.sql
#   --skip-migrate        přeskočí npx prisma migrate deploy
#   --skip-build          přeskočí npm run build (jen pro nouzi)
#   --skip-equipment-migrate  přeskočí migrace Majetku (jen pro nouzi — Majetek pak nepoběží)
#   --announce            po PM2 restartu vynutí announce (alias; default běží vždy)
#   --skip-announce       přeskočí rozesílání systémových novinek

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

DEPLOY_BRANCH="${DEPLOY_BRANCH:-main}"
PM2_NAME="${PM2_APP_NAME:-appintegraf}"
SKIP_MIGRATE=0
SKIP_BUILD=0
SKIP_EQUIPMENT_MIGRATE=0
DO_PLANOVANI=0
FORCE_ANNOUNCE=0
SKIP_ANNOUNCE=0
SQL_FILES=()

usage() {
  sed -n '1,25p' "$0" | tail -n +2
  exit 0
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --branch)
      DEPLOY_BRANCH="${2:?chybí název větve}"
      shift 2
      ;;
    --planovani-upgrade) DO_PLANOVANI=1; shift ;;
    --apply-sql)
      SQL_FILES+=("${2:?chybí cesta k SQL souboru}")
      shift 2
      ;;
    --skip-migrate) SKIP_MIGRATE=1; shift ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    --skip-equipment-migrate) SKIP_EQUIPMENT_MIGRATE=1; shift ;;
    --announce) FORCE_ANNOUNCE=1; shift ;;
    --skip-announce) SKIP_ANNOUNCE=1; shift ;;
    --pm2-name)
      PM2_NAME="${2:?}"
      shift 2
      ;;
    -h|--help) usage ;;
    *)
      echo "Neznámý argument: $1 (zkuste --help)" >&2
      exit 1
      ;;
  esac
done

if [[ ! -f .env ]]; then
  echo "CHYBA: V $ROOT chybí soubor .env (potřeba DATABASE_URL, AUTH_*, …)." >&2
  exit 1
fi

if [[ "$ROOT" == *appintegraf-test* && "$DEPLOY_BRANCH" == "main" && "$PM2_NAME" == "appintegraf" ]]; then
  echo "CHYBA: Spouštíte produkční deploy v test adresáři ($ROOT)." >&2
  echo "  Tím by se přepsala větev test kódem z main a restartoval by se špatný PM2 proces." >&2
  echo "  Použijte:" >&2
  echo "    DEPLOY_BRANCH=test PM2_APP_NAME=appintegraf-test ./scripts/deploy-server.sh" >&2
  echo "  nebo:" >&2
  echo "    ./scripts/deploy-server.sh --branch test --pm2-name appintegraf-test" >&2
  exit 1
fi

echo "==> Nasazení: větev=$DEPLOY_BRANCH | PM2 proces=$PM2_NAME | adresář=$ROOT"

echo "==> Git: package-lock.json – zahodit lokální změny (po npm install na serveru často přepsán)"
git restore package-lock.json 2>/dev/null || true

echo "==> Git: fetch + pull (jen fast-forward, větev: $DEPLOY_BRANCH)"
git fetch origin "$DEPLOY_BRANCH"
git checkout "$DEPLOY_BRANCH"
git pull --ff-only origin "$DEPLOY_BRANCH"

echo "==> Git: ověření (musí odpovídat origin/$DEPLOY_BRANCH, žádné lokální změny)"
branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" != "$DEPLOY_BRANCH" ]]; then
  echo "CHYBA: očekávána větev $DEPLOY_BRANCH, aktuální: $branch" >&2
  exit 1
fi

head_sha="$(git rev-parse HEAD)"
origin_sha="$(git rev-parse "origin/$DEPLOY_BRANCH")"
if [[ "$head_sha" != "$origin_sha" ]]; then
  echo "CHYBA: HEAD se neshoduje s origin/$DEPLOY_BRANCH." >&2
  echo "  HEAD:                  $head_sha" >&2
  echo "  origin/$DEPLOY_BRANCH: $origin_sha" >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "CHYBA: pracovní kopie není čistá (soubory mimo Git):" >&2
  git status --short
  exit 1
fi

echo "    OK: $(git log -1 --oneline)"

# Migrace Majetku běží PŘED npm install: když selže, zůstane původní build, balíčky i Prisma
# klient, takže i restart PM2 nahodí konzistentní starou verzi. Migrace jen přidávají sloupce
# (stará verze kódu je ignoruje) a stačí jim mysql2 z dosavadních node_modules.
if [[ "$SKIP_EQUIPMENT_MIGRATE" -eq 0 ]]; then
  echo "==> SQL: modul Majetek (idempotentní migrace; bez nich by nový kód Majetku nefungoval)"
  set +e
  npm run db:equipment-migrate
  equipment_migrate_exit=$?
  set -e
  if [[ "$equipment_migrate_exit" -ne 0 ]]; then
    echo "" >&2
    echo "CHYBA: migrace Majetku skončila s kódem $equipment_migrate_exit — nasazení zastaveno před npm install a buildem." >&2
    echo "  Běží dál předchozí verze aplikace; build, balíčky i Prisma klient zůstaly původní (restart PM2 je bezpečný)." >&2
    echo "  Zjistěte příčinu (práva ALTER, DATABASE_URL v .env) a nasazení zopakujte, nebo SQL spusťte ručně:" >&2
    echo "    sudo mysql <databáze> < prisma/migrations/20261003120000_equipment_label_printing/migration.sql" >&2
    echo "  Nouzově lze nasadit s --skip-equipment-migrate (Majetek pak nepoběží, dokud migrace neproběhne)." >&2
    exit 1
  fi
fi

echo "==> npm install (--legacy-peer-deps)"
npm install --legacy-peer-deps

if [[ "$SKIP_MIGRATE" -eq 0 ]]; then
  echo "==> Prisma: migrate deploy"
  set +e
  npx prisma migrate deploy
  migrate_exit=$?
  set -e
  if [[ "$migrate_exit" -ne 0 ]]; then
    echo ""
    echo "Upozornění: migrate deploy skončil s kódem $migrate_exit."
    echo "  Často OK, pokud v repu nejsou žádné migrace v prisma/migrations (P3005)"
    echo "  nebo pokud schéma spravujete jinak. Pokračuji v nasazení."
    echo ""
  fi
fi

echo "==> SQL: modul Makety (tabulky + work_type + queue_position)"
set +e
npm run db:makety-migrate
makety_migrate_exit=$?
npm run db:makety-work-type
makety_work_type_exit=$?
npm run db:makety-queue
makety_queue_exit=$?
npm run db:makety-quote
makety_quote_exit=$?
npm run db:makety-iml-applied
makety_iml_exit=$?
set -e
if [[ "$makety_migrate_exit" -ne 0 || "$makety_work_type_exit" -ne 0 || "$makety_queue_exit" -ne 0 || "$makety_quote_exit" -ne 0 || "$makety_iml_exit" -ne 0 ]]; then
  echo "Upozornění: některá makety migrace skončila chybou (migrate=$makety_migrate_exit work_type=$makety_work_type_exit queue=$makety_queue_exit quote=$makety_quote_exit iml=$makety_iml_exit)."
  echo "  Na serveru spusťte ručně:"
  echo "    npm run db:makety-migrate"
  echo "    npm run db:makety-work-type"
  echo "    npm run db:makety-queue"
  echo "    npm run db:makety-quote"
  echo "    npm run db:makety-iml-applied"
  echo ""
fi

echo "==> SQL: Požadavky + Helpdesk (db:pozadavky-migrate)"
set +e
npm run db:pozadavky-migrate
pozadavky_migrate_exit=$?
set -e
if [[ "$pozadavky_migrate_exit" -ne 0 ]]; then
  echo "Upozornění: db:pozadavky-migrate skončil s kódem $pozadavky_migrate_exit."
  echo "  Na serveru spusťte ručně: npm run db:pozadavky-migrate"
  echo ""
fi

echo "==> SQL: modul Štítky (db:stitky-migrate)"
set +e
npm run db:stitky-migrate
stitky_migrate_exit=$?
set -e
if [[ "$stitky_migrate_exit" -ne 0 ]]; then
  echo "Upozornění: db:stitky-migrate skončil s kódem $stitky_migrate_exit."
  echo "  Na serveru spusťte ručně: npm run db:stitky-migrate"
  echo ""
fi

echo "==> SQL: modul Projekty (db:projekty-migrate)"
set +e
npm run db:projekty-migrate
projekty_migrate_exit=$?
set -e
if [[ "$projekty_migrate_exit" -ne 0 ]]; then
  echo "Upozornění: db:projekty-migrate skončil s kódem $projekty_migrate_exit."
  echo "  Na serveru spusťte ručně: npm run db:projekty-migrate"
  echo ""
fi

echo "==> SQL: IML CMYK přepínače (db:iml-cmyk-flags)"
set +e
npm run db:iml-cmyk-flags
iml_cmyk_exit=$?
set -e
if [[ "$iml_cmyk_exit" -ne 0 ]]; then
  echo "Upozornění: db:iml-cmyk-flags skončil s kódem $iml_cmyk_exit."
  echo "  Na serveru spusťte ručně: npm run db:iml-cmyk-flags"
  echo ""
fi

echo "==> SQL: IML e-shop (db:iml-eshop-migrate)"
set +e
npm run db:iml-eshop-migrate
iml_eshop_exit=$?
set -e
if [[ "$iml_eshop_exit" -ne 0 ]]; then
  echo "Upozornění: db:iml-eshop-migrate skončil s kódem $iml_eshop_exit."
  echo "  Na serveru spusťte ručně: npm run db:iml-eshop-migrate"
  echo ""
fi

echo "==> SQL: modul Technologie (tabulky + společné stroje + velikosti archů)"
set +e
npm run db:technologie-migrate
technologie_migrate_exit=$?
npm run db:shared-machines-migrate
shared_machines_exit=$?
npm run db:technologie-sheet-sizes-migrate
technologie_sizes_exit=$?
set -e
if [[ "$technologie_migrate_exit" -ne 0 || "$shared_machines_exit" -ne 0 || "$technologie_sizes_exit" -ne 0 ]]; then
  echo "Upozornění: některá technologie migrace skončila chybou (technologie=$technologie_migrate_exit shared-machines=$shared_machines_exit sheet-sizes=$technologie_sizes_exit)."
  echo "  Na serveru spusťte ručně:"
  echo "    npm run db:technologie-migrate"
  echo "    npm run db:shared-machines-migrate"
  echo "    npm run db:technologie-sheet-sizes-migrate"
  echo ""
fi

if [[ "$DO_PLANOVANI" -eq 1 ]]; then
  echo "==> SQL upgrade plánování (db:planovani-upgrade)"
  npm run db:planovani-upgrade
fi

if [[ "${#SQL_FILES[@]}" -gt 0 ]]; then
  echo "==> SQL migrace (--apply-sql)"
  if [[ -z "${DATABASE_URL:-}" ]]; then
    set -a; . ./.env; set +a
  fi
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "CHYBA: DATABASE_URL není k dispozici (ani v .env)." >&2
    exit 1
  fi

  if [[ "$DATABASE_URL" =~ ^mysql://([^:]+):([^@]+)@([^:/]+)(:([0-9]+))?/([^?]+) ]]; then
    DB_USER="${BASH_REMATCH[1]}"
    DB_PASS="${BASH_REMATCH[2]}"
    DB_HOST="${BASH_REMATCH[3]}"
    DB_PORT="${BASH_REMATCH[5]:-3306}"
    DB_NAME="${BASH_REMATCH[6]}"
  else
    echo "CHYBA: neumím rozparsovat DATABASE_URL." >&2
    exit 1
  fi

  for f in "${SQL_FILES[@]}"; do
    if [[ -f "$f" ]]; then
      sql_path="$f"
    elif [[ -f "prisma/migrations/$f" ]]; then
      sql_path="prisma/migrations/$f"
    elif [[ -f "prisma/manual-migrations/$f" ]]; then
      sql_path="prisma/manual-migrations/$f"
    else
      echo "CHYBA: SQL soubor nenalezen: $f (ani v prisma/migrations/ ani manual/)" >&2
      exit 1
    fi
    echo "  -> aplikuji: $sql_path"
    mysql --default-character-set=utf8mb4 \
      -u "$DB_USER" -p"$DB_PASS" -h "$DB_HOST" -P "$DB_PORT" "$DB_NAME" \
      < "$sql_path"
  done
fi

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Next.js: build"
  # Typecheck + webpack u velkého projektu snadno přesáhne výchozí ~2 GB heap
  export NODE_OPTIONS="${NODE_OPTIONS:+${NODE_OPTIONS} }--max-old-space-size=6144"
  echo "    NODE_OPTIONS=$NODE_OPTIONS"
  npm run build
else
  echo "==> Next.js: build přeskočen (--skip-build)"
fi

echo "==> SQL: system_release_announcements (db:system-release-announcements)"
set +e
npm run db:system-release-announcements
sra_exit=$?
set -e
if [[ "$sra_exit" -ne 0 ]]; then
  echo "Upozornění: db:system-release-announcements skončil s kódem $sra_exit."
  echo "  Na serveru spusťte ručně: npm run db:system-release-announcements"
  echo "  nebo: ./scripts/deploy-server.sh --apply-sql 20261111_system_release_announcements.sql"
  echo ""
fi

echo "==> PM2: restart $PM2_NAME"
pm2 restart "$PM2_NAME"

# Systémové novinky (data/release-notes.json → zvonek): default na test i produkci
if [[ "$SKIP_ANNOUNCE" -eq 1 ]]; then
  echo "==> Novinky: přeskočeno (--skip-announce)"
else
  echo "==> Novinky: announce:release (větev=$DEPLOY_BRANCH)"
  set +e
  npm run announce:release
  announce_exit=$?
  set -e
  if [[ "$announce_exit" -ne 0 ]]; then
    echo ""
    echo "!!! NOVINKY SE NEODESLALY (announce:release exit $announce_exit). Deploy aplikace jinak OK."
    echo "  Ručně: npm run announce:release"
    echo "  Znovu po chybě: npm run announce:release -- --force"
    echo ""
  fi
fi

echo ""
echo "Nasazení dokončeno."
