# Nasazení (produkce)

Stručný návod pro nasazení aplikace **APPIntegraf** na Linux server po odeslání změn do Gitu (`git push`).

## Automatický skript (doporučeno)

Skript před stažením obnoví `package-lock.json` z repa (aby `git pull` nepadal po předchozím `npm install` na serveru), stáhne kód z `origin/main`, ověří shodu s Gitem, nainstaluje závislosti, zkusí Prisma migrace, spustí modulové SQL migrace (Majetek, Makety, Požadavky, Štítky, IML CMYK, **IML e-shop** `db:iml-eshop-migrate`, Technologie, …), volitelně SQL upgrade plánování, provede build a restartuje PM2.

| | |
|---|---|
| **Soubor** | [`scripts/deploy-server.sh`](scripts/deploy-server.sh) |
| **Spuštění** | z kořene repozitáře na serveru |

```bash
cd /var/www/appintegraf
chmod +x scripts/deploy-server.sh   # jednou
./scripts/deploy-server.sh
```

Pokud Linux hlásí `bash\r: No such file or directory`, soubor má **Windows konce řádků (CRLF)**. Oprava na serveru: `sed -i 's/\r$//' scripts/deploy-server.sh` — nebo stáhněte z Gitu verzi s `.gitattributes` (`*.sh` → LF).

### Přepínače

| Přepínač | Význam |
|----------|--------|
| `--branch NÁZEV` | Git větev k nasazení (výchozí `main`). |
| `--pm2-name NÁZEV` | Název procesu PM2 (výchozí `appintegraf`). |
| `--planovani-upgrade` | Spustí `npm run db:planovani-upgrade` (SQL změny modulu plánování výroby). |
| `--apply-sql SOUBOR` | Aplikuje SQL soubor z `prisma/migrations/` (lze uvést víckrát). |
| `--skip-migrate` | Přeskočí `npx prisma migrate deploy`. |
| `--skip-build` | Přeskočí `npm run build` (nouzově). |
| `--announce` | Alias; rozesílání novinek běží defaultně na testu i produkci. |
| `--skip-announce` | Přeskočí rozesílání systémových novinek. |

Proměnné prostředí `DEPLOY_BRANCH` a `PM2_APP_NAME` mají stejný efekt jako `--branch` a `--pm2-name`.

### Nasazení test prostředí

Vedle produkce může na stejném serveru běžet **test instance** (jiný adresář, jiná větev, jiný PM2 proces, jiný port, jiná databáze). Detailní setup: viz [`git.md`](./git.md).

```bash
cd /var/www/appintegraf-test
DEPLOY_BRANCH=test PM2_APP_NAME=appintegraf-test ./scripts/deploy-server.sh
# nebo ekvivalentně:
./scripts/deploy-server.sh --branch test --pm2-name appintegraf-test
```

**Důležité:** V adresáři `/var/www/appintegraf-test` **nikdy** nespouštějte `./scripts/deploy-server.sh` bez parametrů — výchozí režim je produkce (`main` + PM2 `appintegraf`). Tím by se test adresář přepsal kódem z `main` a restartoval by se špatný proces. Skript tuto chybu od verze s deploy guardem odmítne.

Po deployi ověřte `pm2 status`: restart musí být **`appintegraf-test`** (port 3011), ne `appintegraf` (produkce).

### Co skript po `git pull` ověří

- aktuální větev je **`main`**;
- **`HEAD`** odpovídá **`origin/main`** (server má přesně commit z GitHubu);
- **čistý working tree** (žádné neuložené změny v sledovaných souborech).

Při nesouladu skript skončí chybou a build ani restart se nespustí.

### Požadavky na serveru

- soubor **`.env`** v kořeni projektu (`DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, …);
- **Node.js** v rozsahu z `package.json` (`engines`);
- **PM2** s aplikací (např. `ecosystem.config.js`, výchozí název `appintegraf`);
- oprávnění ke **`git pull`** v adresáři projektu.

### Prisma migrace

`npx prisma migrate deploy` může skončit chybou (např. **P3005**), pokud v repu nejsou migrace ve `prisma/migrations`, ale databáze už tabulky obsahuje — u tohoto projektu to může být očekávané. Skript v takovém případě vypíše upozornění a **pokračuje**. Schéma pro modul plánování se někdy doplňuje skriptem `db:planovani-upgrade`.

### Ruční postup (bez skriptu)

1. `git pull origin main` (případně `git restore package-lock.json`, pokud Git hlásí lokální změny).
2. `npm install --legacy-peer-deps`
3. `npx prisma generate` (běží i v `postinstall`)
4. volitelně `npx prisma migrate deploy`
5. při potřebě SQL pro plánování: `npm run db:planovani-upgrade`
6. `npm run build` (heap 6 GB přes `node --max-old-space-size=6144`; deploy skript nastaví i `NODE_OPTIONS`)
7. `pm2 restart appintegraf` (nebo váš název procesu)

### Systémové novinky (zvonek po nasazení)

Po úspěšném deployi (test i produkce) skript automaticky zavolá `npm run announce:release`. Ten přečte [`data/release-notes.json`](data/release-notes.json) a do zvonku (`type: system_update`) pošle jen **ještě neoznámené** release.

**Filtrování podle modulů:** každá položka má `modules` (klíče jako v administraci: `makety`, `iml`, `calendar`, …). Uživatel dostane jen body, ke kterým má alespoň `read` přístup. Prázdné `modules: []` = globální novinka pro všechny aktivní uživatele. Jedna notifikace = jeden release (v message jen relevantní body).

**Workflow:**

1. Před nasazením doplňte do `data/release-notes.json` nový objekt do `releases` (unikátní `id`, `title`, `items`).
2. Commit + push na `main`.
3. Na serveru `./scripts/deploy-server.sh` — po PM2 se novinky rozešlou samy.
4. Hotfix bez položky v JSON = žádná notifikace.

Příklad položky:

```json
{
  "id": "2026-11-11-makety",
  "date": "2026-11-11",
  "title": "Aktualizace systému",
  "items": [
    { "modules": ["makety"], "text": "Fronta maket a upozornění na deadline." },
    { "modules": [], "text": "Rychlejší načítání dashboardu." }
  ]
}
```

| Příkaz | Účel |
|--------|------|
| `npm run db:system-release-announcements` | Vytvoří tabulku idempotence (běží i v deploy skriptu) |
| `npm run announce:release` | Ruční rozeslání nezveřejněných novinek |
| `npm run announce:release -- --dry-run` | Náhled bez zápisu |
| `npm run announce:release -- --force` | Smaže záznamy idempotence pro release v JSON a pošle znovu |

Vypnutí novinek u konkrétního deploye: `--skip-announce`.

SQL soubor: [`prisma/migrations/20261111_system_release_announcements.sql`](prisma/migrations/20261111_system_release_announcements.sql).

## Ruční SQL (moduly mimo Prisma migrate)

Po změnách v `schema.prisma` mohou v `prisma/migrations/*.sql` ležet skripty, které je potřeba na produkci spustit ručně (např. modul smluv, osobní údaje u kontaktů). Bez toho může aplikace při dotazu na chybějící sloupce/tabulky spadnout (Next.js „Application error“).

| Soubor | Účel |
|--------|------|
| [`prisma/migrations/20260327_add_contracts_module.sql`](prisma/migrations/20260327_add_contracts_module.sql) | Tabulky evidence smluv |
| [`prisma/migrations/20260327_file_uploads_record_id.sql`](prisma/migrations/20260327_file_uploads_record_id.sql) | `file_uploads.record_id` |
| [`prisma/migrations/20260328_users_personal_contact.sql`](prisma/migrations/20260328_users_personal_contact.sql) | Sloupce `users.personal_phone`, `users.personal_email` (kontakty) |
| [`prisma/migrations/20260408_add_ukoly_module.sql`](prisma/migrations/20260408_add_ukoly_module.sql) | Tabulky modulu Úkoly (`ukoly`, `ukoly_departments`) |
| [`prisma/migrations/20260423_calendar_is_private.sql`](prisma/migrations/20260423_calendar_is_private.sql) | Sloupec `calendar_events.is_private` (soukromé události mimo globální kalendář) |
| [`prisma/migrations/20261111_system_release_announcements.sql`](prisma/migrations/20261111_system_release_announcements.sql) | Tabulka `system_release_announcements` (oznamování systémových novinek) |
| [`prisma/migrations/20261211120000_iml_portal_eshop/migration.sql`](prisma/migrations/20261211120000_iml_portal_eshop/migration.sql) | IML e-shop: `iml_portal_users`, `iml_portal_password_tokens` — **běží v deployi** (`npm run db:iml-eshop-migrate`) |
| [`prisma/migrations/20261217120000_iml_portal_products_seen_at.sql`](prisma/migrations/20261217120000_iml_portal_products_seen_at.sql) | IML e-shop: `products_seen_at` — **běží v deployi** (`db:iml-eshop-migrate`) |
| [`prisma/migrations/20261217130000_iml_products_catalog_listed_at.sql`](prisma/migrations/20261217130000_iml_products_catalog_listed_at.sql) | IML produkty: `catalog_listed_at` — **běží v deployi** (`db:iml-eshop-migrate`) |
| [`prisma/migrations/20261216120000_iml_product_material_alternates.sql`](prisma/migrations/20261216120000_iml_product_material_alternates.sql) | IML náhrady materiálů — **běží v deployi** (`db:iml-eshop-migrate`) |

```bash
mysql -u root -p appintegraf < prisma/migrations/20260328_users_personal_contact.sql
```

**Kalendář (leden 2026+):** po nasazení kódu se sloupcem `is_private` musí být SQL na produkci aplikované **jednou** (dokud neběží plně Prisma migrate). Z kořene projektu:

```bash
./scripts/deploy-server.sh --apply-sql 20260423_calendar_is_private.sql
```

…nebo ruční `mysql` na soubor `prisma/migrations/20260423_calendar_is_private.sql`. Pokud sloupec už existuje, `ALTER` skončí chybou „Duplicate column“ — migrace je hotová, opakovat ne.

## Přenos dat plánování (vývoj → produkce)

Skript **nenahrazuje** kopírování dat v MySQL. Mezi prostředími se tabulky `planovani_*` přenášejí např. přes **`mysqldump`** / import SQL. U dumpu z MySQL 8 na MariaDB může být potřeba nahradit kolaci `utf8mb4_0900_ai_ci` za např. `utf8mb4_unicode_ci` před importem.

## Cron úlohy

Produkce musí pravidelně volat cron endpointy s `CRON_SECRET` (hlavička `Authorization: Bearer …` nebo `?secret=`).

| Endpoint | Doporučený interval | Účel |
|----------|---------------------|------|
| `POST /api/cron/makety-softproof-reminders` | denně | Softproof: po vypršení odkazu pošle klientovi připomínku s novým odkazem (zapnout v Makety → Nastavení → Softproof) |
| `POST /api/cron/makety-final-approval-reminders` | denně | Grafika: připomínka finálního schválení po softproof approve klientem (interval výchozí 24 h; Makety → Nastavení → Softproof) |
| `POST /api/cron/contracts-expiry` | denně | Končící smlouvy |
| `POST /api/cron/training-reminders` | denně | Termíny testů školení |
| `GET/POST /api/cron/calendar-reminders` | 1–5 min | Připomínky kalendáře |

## Konfigurace PM2

Viz [`ecosystem.config.js`](ecosystem.config.js) — upravte `cwd`, proměnné prostředí a port podle serveru. Citlivé údaje držte v **`.env`** na serveru, ne v repozitáři.

## Složky výměny dat (Admin → Nastavení)

Node na **Linuxu neumí UNC** (`\\server\share\…`). Na produkci/testu:

1. Namountujte Windows share přes CIFS, např. `//192.168.40.247/NewIgis` → `/mnt/newigis` (+ záznam ve `fstab`).
2. V adminu nastavte POSIX cesty: `/mnt/newigis/IN`, `/mnt/newigis/out`.

UNC cesty fungují jen při lokálním běhu na Windows (`npm run dev`).

## Související soubory

- [`scripts/deploy-server.sh`](scripts/deploy-server.sh) — nasazovací skript  
- [`scripts/announce-release.mjs`](scripts/announce-release.mjs) — rozesílání systémových novinek  
- [`data/release-notes.json`](data/release-notes.json) — texty novinek po nasazení  
- [`scripts/run-planovani-db-upgrade.mjs`](scripts/run-planovani-db-upgrade.mjs) — SQL upgrade plánování  
- [`migrations/planovani-igvyroba/README.md`](migrations/planovani-igvyroba/README.md) — migrace dat z databáze PlanovaniVyroby (`migrate:idvyroba`)  
- [`.env.example`](.env.example) — šablona proměnných prostředí  
