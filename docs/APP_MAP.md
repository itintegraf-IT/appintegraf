# Mapa aplikace — IGIS new (APPIntegraf-NEXT)

Stav: 2026-03-26. Zdroj pravdy pro orientaci při vývoji.  
Produktový název v UI: **IGIS new**. Repozitář / DB: INTEGRAF / `appintegraf`.

---

## 1. Účel a stack

Modulární firemní intranet (migrace z PHP). Správa lidí, majetku, kalendáře, výroby, IML, školení a dalších interních procesů.

| Vrstva | Technologie |
|--------|-------------|
| Framework | Next.js 16 App Router, React 19 |
| DB | Prisma 7 + MariaDB (`@prisma/adapter-mariadb`), DB `appintegraf` |
| Auth | NextAuth 5 (credentials, bcrypt, JWT), otplib (TOTP 2FA) |
| UI | Tailwind CSS 4, Radix UI, lucide-react, TipTap, @dnd-kit |
| Validace | zod, react-hook-form |
| Testy | Vitest, Playwright |
| Runtime | Node `>=20.19` (viz `package.json` engines) |

Klíčové vstupní body:

- `auth.ts` — NextAuth
- `proxy.ts` — middleware auth gate (public vs redirect `/login`)
- `app/(dashboard)/layout.tsx` — session + `moduleAccess` pro shell
- `components/layout/Sidebar.tsx` — navigace
- `lib/app-modules.ts` — klíče `module_access`
- `lib/auth-utils.ts` — `hasModuleAccess`, `isAdmin`, `getLayoutAccess`
- `prisma/schema.prisma` — ~149 modelů
- `lib/db.ts` — Prisma client

---

## 2. Auth, RBAC, public vs protected

### Tok

```
Browser → proxy.ts
  ├─ public paths → bez session (login, /public/*, /api/public, softproof, health…)
  └─ ostatní → vyžaduje session → app/(dashboard) + API s auth()
```

Public paths (viz `proxy.ts`): `/login`, `/forgot-password`, `/reset-password`, `/activate`, `/api/auth`, `/api/health`, `/public`, `/api/public`, `/api/makety/softproof`, `/uploads/kiosk`.

### Oprávnění

- Tabulky: `roles`, `user_roles` (`module_access` JSON), fallback `users.role_id`
- Úrovně: `read` | `write` | `admin` (+ speciály např. planovani `tiskar`, jemné flagy makety/štítky)
- Klíče modulů (`APP_MODULE_KEYS`):  
  `contacts`, `equipment`, `calendar`, `planovani`, `vyroba`, `contracts`, `kiosk`, `training`, `iml`, `materialy`, `ukoly`, `stitky`, `makety`, `personalistika`, `projekty`, `vykresy`, `technologie`
- Role `admin` = plný přístup
- Per-modul: často `lib/{modul}/access.ts`
- Sidebar filtruje položky podle `moduleAccess` (`Record<string, boolean>` z layoutu)

### Session

JWT ~8 h, sliding 30 min; v tokenu `id`, `username`, `roleId`, `departmentId`, `passwordVersion`. Invalidace při změně hesla / deaktivaci.

---

## 3. Strom rout

### Veřejné (mimo dashboard layout)

| Path | Účel |
|------|------|
| `/login` | Přihlášení |
| `/activate` | Aktivace účtu |
| `/forgot-password`, `/reset-password` | Obnova hesla |
| `/public/phone-list` | Telefonní seznam |
| `/public/equipment-request` | Požadavek na techniku |
| `/public/softproof/[token]` | Softproof makety |
| `/public/iml-preview/[token]` | Náhled IML produktu |
| `/public/iml-eshop` | IML zákaznický e-shop (katalog, košík, objednávky) |
| `/public/kiosk/[token]` | Kiosk player |
| `/public/it-vendor-request/[token]` | Externí IT požadavek |
| `/public/personalistika`, `…/odeslano` | Veřejný HR formulář |

### Autentizované — sidebar moduly

| Label | Path | `module` key |
|-------|------|--------------|
| Dashboard | `/` | — (vždy) |
| Kontakty | `/contacts` | `contacts` |
| Majetek | `/equipment` | `equipment` |
| Kalendář | `/calendar` | `calendar` |
| Úkoly | `/ukoly` | `ukoly` |
| Projekty | `/projekty` (+ boards, moje-prace) | `projekty` |
| Štítky výroba | `/stitky` | `stitky` |
| Makety a grafika | `/makety` | `makety` |
| Personalistika | `/personalistika` | `personalistika` |
| Evidence smluv | `/contracts` | `contracts` |
| Plánování výroby | `/planovani` | `planovani` |
| Výroba | `/vyroba` | `vyroba` |
| IML | `/iml` (+ inquiries, vyseky, pantone) | `iml` |
| Katalog materiálů | `/materialy` | `materialy` |
| Výkresy | `/vykresy` | `vykresy` |
| Technologie | `/technologie` | `technologie` |
| Kiosk Monitory | `/kiosk` | `kiosk` |
| Telefonní seznam | `/phone-list` | — |
| IT požadavky | `/pozadavky` | — |
| IT Školení | `/training` | `training` |
| Admin | `/admin`, `/admin/reports` | `isAdmin` |
| Profil / Nastavení | `/profile`, `/settings` | — |

Další dashboard cesty: `/q/[code]` (QR majetku), `/stroje` (sdílené stroje), `/help/[slug]`.

Route group `(dashboard)` se v URL **neobjevuje**.

---

## 4. Katalog modulů

Pro každý modul: UI · API · lib · data · docs.

### Kontakty (`contacts`)

- **UI:** `app/(dashboard)/contacts/` — list, add, `[id]`, edit, import
- **API:** `app/api/contacts/` (~6) — CRUD, import/export/suggest
- **Lib:** kontakty přes users/departments; `contact_*` v Prisma
- **Docs:** manuál v `MANUAL_MODULY_HOTOVE.md`

### Majetek (`equipment`)

- **UI:** `app/(dashboard)/equipment/` — items, rooms, inventura, přesuny, protokoly, settings, scan; QR landing `/q/[code]`
- **API:** `app/api/equipment/` (~42) — items, rooms, QR, inventury, requests, labels, data-prep
- **Lib:** `lib/equipment/` (+ `CLAUDE.md`); access v `lib/equipment/access.ts`
- **Data:** `equipment_items`, categories, rooms, assignments, transfers, inventories, qr_pool, requests…
- **Docs:** `MODUL_MAJETEK_QR.md`, `MODUL_MAJETEK_POZADAVKY.md`
- **Agent rules:** `lib/equipment/CLAUDE.md`, `app/api/equipment/CLAUDE.md`, `app/(dashboard)/equipment/CLAUDE.md`
- **Konvence:** mutace přes API (ne Server Actions); RSC pro čtení

### Kalendář (`calendar`)

- **UI:** `app/(dashboard)/calendar/` — events, resources (rooms/vehicles)
- **API:** `app/api/calendar/` (~13) — events, reservations, approve
- **Lib:** `lib/calendar-*.ts`, resource-reservation helpers
- **Data:** `calendar_events`, participants, approvals, resources, reservations
- **Docs:** `MODUL_KALENDAR.md`, `KALENDAR_SCHVALOVANI_FAZE2.md`, `KALENDAR_NAVOD_UZIVATEL.md`

### Úkoly (`ukoly`)

- **UI:** `app/(dashboard)/ukoly/` — list, new, `[id]`, zadani, archive, stats
- **API:** `app/api/ukoly/` (~5)
- **Data:** `ukoly`, `ukoly_departments`
- **Docs:** `MODUL_UKOLY.md`

### Projekty (`projekty`)

- **UI:** `app/(dashboard)/projekty/` — boards, cards, moje-prace, todo; `components/projekty/`
- **API:** `app/api/projekty/` (~30) — boards → lists → cards, checklists, notes
- **Lib:** `lib/projekty/`
- **Data:** PascalCase: `Workspace`, `Board`, `BoardList`, `Card`, members, labels, checklists, notes, `PersonalTodo`
- **Docs:** `MODUL_PROJEKTY_REDESIGN_RESEARCH.md`
- **Agent rules:** `components/projekty/CLAUDE.md` (+ pointery v api/lib/dashboard)
- **Konvence:** UI z `components/projekty/ui/`; mutace přes API; `db:projekty-migrate`

### Štítky (`stitky`)

- **UI:** `app/(dashboard)/stitky/` — orders, fronta, paletovky, templates, settings
- **API:** `app/api/stitky/` (~18)
- **Lib:** `lib/stitky/`
- **Data:** `stitky_orders`, label rows, templates, paletovky, settings
- **Docs:** `MODUL_STITKY.md`, `docs/Stitky_Vyroba/AGENT_SPEC.md`

### Makety (`makety`)

- **UI:** `app/(dashboard)/makety/` — workflow, fronta, kalendář, softproof settings; layout má vlastní module gate
- **API:** `app/api/makety/` (~28) — transition/approve/reject, softproof token, queue
- **Lib:** `lib/makety/`, kořenové `makety-*.ts`
- **Data:** `makety`, status_log, comments, softproof_links, file_events, departments
- **Public:** `/public/softproof/[token]`

### Personalistika (`personalistika`)

- **UI:** `app/(dashboard)/personalistika/` + public formulář
- **API:** `app/api/personalistika/` (~16)
- **Lib:** `lib/personalistika-db.ts`, `lib/personalistika/` — **mimo Prisma** (raw SQL)
- **Public:** `/public/personalistika`

### Evidence smluv (`contracts`)

- **UI:** `app/(dashboard)/contracts/`
- **API:** `app/api/contracts/` (~9) — CRUD, approve/submit/transition, files
- **Lib:** `lib/contracts/`
- **Data:** `contracts`, types, workflow_steps, approvals
- **Docs:** `MODUL_EVIDENCE_SMLOUV.md`, `Evidence_smluv.md`

### Plánování (`planovani`)

- **UI:** `app/(dashboard)/planovani/` — builder, tiskar, admin, daily report
- **API:** `app/api/planovani/` (~15)
- **Lib:** `lib/planovani-*.ts`
- **Data:** `planovani_blocks`, codebook, company_days, machine hours/exceptions
- **Migrace:** `migrations/planovani-igvyroba/`, `npm run migrate:planovani`

### Výroba (`vyroba`)

- **UI:** `app/(dashboard)/vyroba/` — jobs, kontrola, generovani, nastaveni
- **API:** `app/api/vyroba/` (~11)
- **Lib:** `lib/vyroba/` — generátory (DPB, IGT, NEXGO…), TXT I/O
- **Data:** `vyroba_settings`, job_config, employees, box_state, audit
- **Docs:** `NAVRH_MODUL_VYROBA.md`, `MANUAL_VYROBA.md`, `DOKUMENTACE_*vyrobaceniny*`, `VYROBA_TISK.md`

### IML (`iml`) — největší modul

- **UI:** `app/(dashboard)/iml/` — customers, products, orders, inquiries, vyseky/shapes/tools/die-cuts/technologie/impositions, imports/exports, pantone, settings
- **API:** `app/api/iml/` (~91)
- **Lib:** `lib/iml/`, kořenové `iml-*.ts`
- **Data:** `iml_customers`, products, orders/items, inquiries, shape/tool catalog, die-cuts, foils, pantone, export templates…
- **Docs:** `MODUL_IML.md`, `IML_XML_EXPORT_OBJEDNAVKY.md`, `IML_VYSEKY*.md`, `iml_newsec.md`, `IML_NEWSEC_IMPLEMENTATION.md`, `IML_IGIS_MIGRATION_RUNBOOK.md`, …
- **Public:** `/public/iml-preview/[token]`, `/public/iml-eshop` (zákaznický e-shop)

### Materiály (`materialy`)

- **UI:** `app/(dashboard)/materialy/` — kategorie papír/folie/laky/barvy
- **API:** `app/api/materialy/` (~8)
- **Lib:** `lib/materialy/`
- **Data:** `material_categories` → subcategories → `materials`
- **Docs:** `MODUL_MATERIALY.md`

### Výkresy (`vykresy`)

- **UI:** `app/(dashboard)/vykresy/` + `/stroje`
- **API:** `app/api/vykresy/` (~6), `app/api/shared-machines/` (~2)
- **Lib:** `lib/vykresy/`, `lib/shared-machines/`
- **Data:** `vykresy`, `shared_machines`
- **Docs:** `MODUL_VYKRESY.md`

### Technologie (`technologie`)

- **UI:** `app/(dashboard)/technologie/` — records, číselníky (stroje, typy, velikosti, vysekova zarizeni)
- **API:** `app/api/technologie/` (~13)
- **Lib:** `lib/technologie/`
- **Data:** `technologie`, sheet_types/sizes, die_cut_devices, products
- **Docs:** `MODUL_TECHNOLOGIE.md`

### Kiosk (`kiosk`)

- **UI:** `app/(dashboard)/kiosk/`
- **API:** `app/api/kiosk/` (~6)
- **Lib:** `lib/kiosk/`
- **Data:** `presentations` → `slides`
- **Public:** `/public/kiosk/[token]`

### IT požadavky / Helpdesk / Vendor / Network

- **UI:** `/pozadavky`, `/pozadavky/helpdesk`, `/pozadavky/externi/…`
- **API:** `helpdesk` (~9), `it-vendor-requests` (~8), `it-network` (~7)
- **Lib:** `lib/helpdesk/`, `lib/it-vendor-request/`, `lib/it-network/`
- **Data:** `helpdesk_tickets/comments`, `it_vendor_requests` (+ nested), VLANs → subnets → IPs → ports
- **Docs:** `MODUL_HELPDESK.md`, `MODUL_IT_VENDOR_REQUESTS.md`
- **Public:** `/public/it-vendor-request/[token]`

### Školení (`training`)

- **UI:** `app/(dashboard)/training/` — user + manage (materials, tests, questions, groups, assignments)
- **API:** `app/api/training/` (~22)
- **Lib:** `lib/training/`
- **Data:** `tests`, questions, assignments, attempts, learning_materials

### Admin

- **UI:** `app/(dashboard)/admin/` — users, roles, departments, backup, reports, calendar approvers, email/exchange/softproof settings
- **API:** `app/api/admin/` (~29), `roles`, `departments`, `contract-types`
- **Docs:** `ADMIN_ZALOHA.md`, `AUTH_SPRAVA_HESEL.md`

### Ostatní API (bez samostatného sidebar modulu)

| Prefix | Účel |
|--------|------|
| `app/api/auth/` | NextAuth, TOTP, activate/reset (~8) |
| `app/api/cron/` | Reminders (calendar, contracts, makety, training, IML) — Bearer `CRON_SECRET` |
| `app/api/notifications/` | In-app notifikace |
| `app/api/public/` | Tokenové vstupy (~11) |
| `app/api/health/` | Healthcheck DB |
| `app/api/me/`, `profile/` | Aktuální uživatel / profil |
| `app/api/phone-list/` | Telefonní seznam |

**Celkem API:** ~430 `route.ts` ve 33 top-level modulech.

---

## 5. Datový model — domény

Soubor: `prisma/schema.prisma` (~149 modelů).

| Doména | Hlavní entity |
|--------|----------------|
| Identity / systém | `users`, `roles`, `user_roles`, departments, groups, shared_mails, audit_log, notifications, system_settings, file_uploads, release_announcements |
| Kalendář | events, participants, approvals, resources, reservations |
| Smlouvy / kontakty | contracts + workflow/approvals; contact_imports/tags |
| Úkoly / Makety | `ukoly`; `makety` + softproof/comments/status |
| Majetek | items ← categories/rooms; assignments, transfers, QR, inventories, requests |
| Helpdesk / IT | tickets; vendor requests; network VLANs/subnets/IPs |
| Školení / kiosk | tests/questions/assignments; presentations/slides |
| IML | customers, products, orders, inquiries, shapes/tools/die-cuts, pantone… |
| Materiály | categories → subcategories → materials |
| Výroba / plánování | vyroba_*; planovani_* |
| Štítky / tech / výkresy | stitky_*; technologie_*; shared_machines; vykresy |
| Projekty | Workspace → Board → BoardList → Card (+ checklists, notes, todos) |

**Mimo Prisma:** personalistika (`lib/personalistika-db.ts`).

**Hub:** `users` napojený napříč téměř všemi moduly.

---

## 6. Sdílená infrastruktura

| Oblast | Kde |
|--------|-----|
| Shell / sidebar | `components/layout/` (`DashboardShell`, `Sidebar`, `SidebarContext`) |
| UI primitives | `components/ui/` |
| Notifikace | `notifications` model + API; release announcements |
| Help (markdown) | `/help/[slug]` ← `lib/help/`, `docs/` |
| Cron | `app/api/cron/*` + `CRON_SECRET` |
| Backup | admin backup + `lib/backup/`, `ADMIN_ZALOHA.md` |
| E-mail | `lib/email.ts`, admin settings email/exchange |
| Upload / soubory | `file_uploads`, modulové `…/files` routy |
| Navigace helpers | `lib/navigation/` |

Architektura vrstev:

```
UI (app/(dashboard) + components)
  → API (app/api/**/route.ts)
    → lib/auth-utils + lib/{modul}
      → Prisma (MariaDB) | personalistika raw SQL
```

---

## 7. Ops

### Konfigurace

- `.env` / `.env.example` — `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `CRON_SECRET`, …
- `ecosystem.config.js` — PM2
- `next.config.ts`, `prisma.config.ts`

### Deploy

Viz `nasazeni.md`, `git.md`:

- `scripts/deploy-server.sh` — pull, install, Prisma, build (heap 6 GB), PM2
- Produkce typicky `/var/www/appintegraf`; test `/var/www/appintegraf-test` (větev `test`)
- Část schématu: ruční SQL v `prisma/migrations/*.sql` + `npm run db:*-migrate`
- Po deployi: `npm run announce:release` (`data/release-notes.json`)

### Vývojové skripty (výběr)

| Skript | Účel |
|--------|------|
| `npm run dev` | Dev server (webpack, heap 6 GB) |
| `npm run build` / `start` | Produkce |
| `npm test` / `test:e2e` | Vitest / Playwright |
| `db:*-migrate` | Modulové SQL migrace |
| `migrate:planovani` | Data z igvyroba |
| `db:ensure-admin` | Admin uživatel |
| `announce:release` | Oznámení releasu |

---

## 8. Checklist při vývoji

1. Najdi modul v této mapě (UI / API / lib / Prisma / docs).
2. Pokud existuje `CLAUDE.md` v větvi modulu — dodrž ho (equipment, projekty).
3. Přečti relevantní `docs/MODUL_*.md`.
4. Mutace: preferuj API `route.ts` + `auth()` + `hasModuleAccess` / `lib/*/access.ts`.
5. Nový modul: přidej klíč do `lib/app-modules.ts`, položku do Sidebar, access helper, migraci/skript.
6. DB změny: často ruční SQL + `scripts/run-*-migration.mjs`, ne jen `prisma migrate`.
7. Public endpointy: drž v `/public` + `/api/public` (nebo explicitní výjimka v `proxy.ts`).
8. Po větší změně zvaž update této mapy (`docs/APP_MAP.md`) a rule `.cursor/rules/app-map.mdc`.

### Agent rules (`CLAUDE.md`) — kde jsou

- Majetek: `lib/equipment/CLAUDE.md` (+ api/dashboard pointery)
- Projekty: `components/projekty/CLAUDE.md` (+ api/lib/dashboard pointery)

### Index dokumentace

Viz `docs/README.md`. Tato mapa: `docs/APP_MAP.md`.
