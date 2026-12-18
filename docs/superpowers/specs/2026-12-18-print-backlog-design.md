# Print Backlog — design + build plan

## Context

Matt tracks 3D prints on a Trello board shared with his Dad. Trello has lots of unneeded features and lacks print-specific ones (material, color, dimension tables, per-user visibility, move permissions). Goal: a self-hosted web app on the homelab that replaces that workflow: a kanban board of prints, user accounts, per-user visibility (Dad sees only his prints, admin sees all), a per-user permission system, full edit history, in-app + ntfy notifications, and print-specific forms. v2 adds Spoolman filament stock.

Repo `print-backlog` is empty (no commits; remote `origin` empty). Greenfield. Node 26 + pnpm (mise) + Docker present.

## Decisions (from Q&A)

- Hosting: Docker Compose on homelab. LAN-only at first, later behind reverse proxy on the internet, so auth must be internet-grade from day 1.
- Auth: username + password (Better Auth), no public signup, admin creates users.
- Columns: admin-editable (seed Backlog / Ready / Printing / Done).
- Uploads: images + model files on a local Docker volume.
- Stack: Next.js full-stack.
- Extras, all in v1: comments, priority + need-by date, requester notified on progress, needs-info flag, estimates (time/grams), printer assignment, reprint/duplicate, archive + search/filter.
- Checklist table: custom columns per print; each row has Qty + Printed count.

## Approaches considered

1. **Next.js full-stack (picked)**: one container, server actions, shadcn/ui + dnd-kit; largest ecosystem.
2. SvelteKit: lighter, smaller UI ecosystem for kanban.
3. React SPA + Hono API: clean split, more moving parts. Not needed for 2–3 users.

## Stack

- Next.js (current, App Router, `output: "standalone"`), TypeScript strict, pnpm.
- Postgres 17, Drizzle ORM + drizzle-kit migrations, `postgres` (postgres-js) driver.
- Better Auth: `username` plugin, `admin` plugin (roles, ban, set password), `emailAndPassword.disableSignUp`, built-in rate limiting, secure cookies, `trustedOrigins` from env.
- UI: Tailwind + shadcn/ui, dnd-kit (drag/drop), react-hook-form + zod (shared schemas client/server), lucide icons, sonner toasts.
- `fractional-indexing` for card order within columns.
- `busboy` for streaming uploads to disk; `sharp` for image thumbnails.
- Tests: Vitest (unit + service tests against a real Postgres in Docker), Playwright (E2E).

## Data model (Drizzle, `src/db/schema/*`)

- Better Auth tables: `user` (+ `role`: admin|member, `ntfyTopic`, `notifyPrefs` jsonb, `banned`), `session`, `account`, `verification`.
- `user_permissions` (userId PK): `canCreate`, `canEditOwn`, `canDeleteOwn`, `canMove`, `canComment`, `canViewAll`. Member defaults: all true except `canMove`, `canViewAll`. Admin role bypasses checks.
- `board_columns`: id, name, position, `isDone` (sets completedAt, archive timer), `notifyRequester` (moving a card here pushes to requester, e.g. Printing, Done).
- `printers`: id, name, active. `labels`: id, name, color. `print_labels` join.
- `prints`: id, title, description, `sourceUrl` (Onshape/Printables/any, icon auto-detected), `onshapeLocation` (free text "Doc > Part Studio > Part"), `material` enum (pla|petg|tpu|asa|abs|other|any), `materialOther`, `color`, `colorAnyOk` bool, `quantity`, `priority` enum (low|normal|high|urgent), `needBy` date, `columnId`, `position` (fractional key), `requesterId`, `printerId`, `estMinutes`, `estGrams`, `needsInfo` bool + `needsInfoNote`, `tableColumns` jsonb `[{key,label,unit?}]`, `duplicatedFromId`, `completedAt`, `archivedAt`, `deletedAt` (soft delete), `createdAt`, `updatedAt`.
- `print_table_rows`: id, printId, position, `values` jsonb (keyed by column key), `qty`, `printedCount`. When rows exist, card shows total = Σqty and progress Σprinted/Σqty.
- `attachments`: id, printId, uploaderId, filename, mime, size, storagePath, kind (image|model), createdAt.
- `comments`: id, printId, authorId, body, createdAt, editedAt.
- `print_events` (history): id, printId, actorId, type (created|updated|moved|commented|attachment_added|attachment_removed|needs_info_set|needs_info_cleared|duplicated|archived|deleted|restored), `diff` jsonb `[{field, from, to}]` (table changes as row added/removed/changed), createdAt.
- `notifications`: id, recipientId, eventId → print_events, readAt.
- `app_settings` (singleton): archiveAfterDays (default 14), ntfyServerUrl, ntfyToken (or env).

Material picker copy (radio cards):
- **PLA**: easiest, stiff, good detail. Softens ~55 °C; indoor use, not in hot cars.
- **PETG**: tougher, slight flex, better heat/UV than PLA. Good all-rounder for functional/outdoor parts.
- **TPU**: flexible, rubber-like. Gaskets, bumpers, phone cases, feet.
- **ASA**: UV- and weather-resistant, heat to ~95 °C. Best for outdoor parts long-term.
- **ABS**: tough, heat-resistant (~95 °C), sandable. Warps; mostly superseded by ASA.
- **No preference** (Matt picks) / **Other** (free text).
Color: text + "any color is fine" toggle. Stored structured so v2 can match Spoolman `material`/`color_hex`.

## Core rules (single source of truth)

- `src/server/authz.ts`: `can(user, action, print?)` and `visiblePrintsWhere(user)`. Members see only `requesterId = user.id` unless `canViewAll`. Estimates, printer, labels-admin, columns, users: admin only. Every server action / route handler goes through a service in `src/server/services/*` that calls `can()`. No client-trusted checks.
- Every mutation runs in one DB transaction that also writes `print_events` (computed diff) and fans out `notifications` rows. After commit: emit to in-process event bus (SSE) and send ntfy.
- Notification recipients: never the actor. Admins get: new print, edit, comment, delete, needs-info answered. Requester gets: moved into a `notifyRequester` column, comment by someone else, needs-info set. Per-user toggles per event type.
- ntfy: `POST {server}/{userTopic}` with Title, Tags, Priority, Click (deep link to print). Optional bearer token. Failure is logged, never fails the user action. "Send test" button in settings.
- Archive: lazy sweep (on board load + hourly `setInterval` in `instrumentation.ts`) sets `archivedAt` for done cards older than `archiveAfterDays`. Manual archive/unarchive too.
- Reprint: copies fields, labels, table (printedCount reset), attachment rows (shared files), new card in first column, event `duplicated` on both.

## Screens

- `/login`. No signup.
- `/` board: horizontal columns, cards show title, requester avatar (admin view), material/color chip, priority + need-by badges, needs-info highlight, table progress "3/5", estimate, thumbnail if image. Column header shows count + Σtime/Σgrams. Drag disabled without `canMove`; "Move to…" menu also present (mobile). Toolbar: search (title/description), filters (requester, material, printer, label, priority, needs-info).
- New/edit print: dialog + full page `/prints/[id]`. Sections: basics, source (URL + Onshape location), material cards, color, quantity **or** table editor (add/rename/remove columns, add rows, qty, printed), priority/need-by, labels, admin-only printer/estimates, attachments (drop zone).
- Print detail: fields, table with printed +/- per row, attachments gallery + model downloads, comments thread, history timeline (diff rendered "Color: black → red"), actions (duplicate, archive, delete, needs-info).
- Notification bell pane: recent events, unread count, mark read/all; live via SSE `/api/events`.
- `/archive`: same filters, list view, restore.
- `/settings`: change password, ntfy topic, per-event toggles, test push.
- `/admin`: users (create, reset password, role, disable, permission toggles), columns (rename, reorder, add, delete-if-empty, flags), printers, labels, app settings.

## Files layout (representative)

- `src/db/schema/{auth,prints,board,notifications}.ts`, `src/db/index.ts`, `drizzle.config.ts`, `drizzle/` migrations, `scripts/seed.ts` (admin from `ADMIN_USERNAME`/`ADMIN_PASSWORD`, default columns).
- `src/lib/auth.ts` (Better Auth server), `src/lib/auth-client.ts`, `src/middleware.ts` (redirect unauthenticated).
- `src/server/authz.ts`, `src/server/history.ts` (diff), `src/server/notify/{fanout,ntfy,bus}.ts`, `src/server/services/{prints,comments,attachments,columns,users}.ts`.
- `src/app/(app)/{page.tsx,prints/[id],archive,settings,admin}`, `src/app/api/{auth/[...all],events,attachments/[id],prints/[id]/attachments}/route.ts`.
- `src/components/board/*`, `src/components/print-form/*`, `src/lib/schemas/print.ts` (zod).
- `Dockerfile` (multi-stage, standalone), `docker-compose.yml` (app, postgres, volumes `pgdata`, `uploads`), `.env.example`, `README.md` (reverse-proxy notes: `BETTER_AUTH_URL`, trusted origins, forwarded headers, upload size limit).

## Build order

0. `git pull` (remote empty now), create branch `main`. Commit this design as `docs/superpowers/specs/2026-12-18-print-backlog-design.md`, then write the detailed task plan (writing-plans skill).
1. Scaffold: Next + TS strict + Tailwind + shadcn + ESLint/Prettier + Vitest; compose with Postgres for dev.
2. Schema + migrations + seed.
3. Better Auth: login, session middleware, admin-created users, change password.
4. `authz.ts` + `history.ts` diff (TDD, unit tests).
5. Print services (create/update/move/delete/duplicate/archive, table rows) with history + fan-out in transaction (tests vs real Postgres).
6. Board UI + drag/drop + filters/search.
7. Print form + table editor + material cards; detail page with history, comments, needs-info.
8. Attachments: streaming upload, auth-checked download, thumbnails.
9. Notifications: bell pane, SSE, ntfy sender, user settings.
10. Admin pages: users/permissions, columns, printers, labels, settings.
11. Archive sweep + archive page.
12. Dockerfile + compose prod, migrate on start, healthcheck, README.
13. Playwright E2E.

## Not in v1 (noted)

- Spoolman (v2): `GET {spoolman}/api/v1/spool` to show stock per material/color in the form and on cards; schema already stores material/color structured.
- Trello import (one-off script from Trello JSON export) if you want to migrate existing cards; cheap to add later.
- 2FA/passkeys: Better Auth plugins, add before exposing to internet if wanted.

## Verification

- `pnpm lint && pnpm typecheck && pnpm test` (Vitest: authz matrix, diff, services vs Postgres in compose).
- `pnpm test:e2e` (Playwright): admin creates member "dad" with canMove=false; dad logs in, sees only own prints, creates print with table + image, cannot drag; admin sees it, drags to Printing; history shows move; dad's notification row created; ntfy call hits a mock server; dad edits color → history diff shows; duplicate + archive flows.
- Manual: `docker compose up --build`, log in as seeded admin, real ntfy push to phone via "Send test", upload STL + photo, restart stack and confirm data/uploads persist.
