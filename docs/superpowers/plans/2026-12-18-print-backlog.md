# Print Backlog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A self-hosted Next.js app that replaces Matt's Trello print board: kanban of prints, accounts with per-user visibility and permissions, edit history, in-app and ntfy notifications, print-specific form with a checklist table.

**Architecture:** One Next.js App Router app. All reads and writes go through service modules in `src/server/services/*`; each service checks `can()` from `src/server/authz.ts`, writes the change, a `print_events` history row and `notifications` rows in one transaction, then emits to an in-process bus (SSE) and sends ntfy after commit. Postgres via Drizzle. Better Auth handles sessions.

**Tech Stack:** Next.js (App Router, standalone output), TypeScript strict, pnpm, Postgres 17, Drizzle ORM + drizzle-kit, Better Auth (username + admin plugins), Tailwind + shadcn/ui, dnd-kit, react-hook-form + zod, fractional-indexing, busboy, sharp, Vitest, Playwright. Tools pinned with mise.

**Spec:** `docs/superpowers/specs/2026-12-18-print-backlog-design.md`

## Global Constraints

- Tools come from mise: `mise.toml` pins `node = "24"` and `pnpm = "12.27.0"`. Run all commands as `mise exec -- pnpm ...` or inside a mise-activated shell. Dockerfile uses `node:24-alpine`.
- TypeScript `strict: true`. No `any` in `src/server`.
- Postgres 17 only. Drizzle migrations generated with drizzle-kit and committed in `drizzle/`.
- No public signup. Admin creates users. Rate limiting on auth endpoints stays enabled.
- Authorization lives only in `src/server/authz.ts` and services. Client checks are cosmetic.
- Non-visible print ids return 404 (never 403) so ids cannot be probed.
- ntfy failure never fails or delays a user action.
- Member default permissions: `canCreate`, `canEditOwn`, `canDeleteOwn`, `canComment` true; `canMove`, `canViewAll` false. Admin bypasses all checks.
- Materials: `pla`, `petg`, `tpu`, `asa`, `abs`, `other`, `any`. Priorities: `low`, `normal`, `high`, `urgent`.
- Seed columns: Backlog, Ready, Printing (notifyRequester), Done (isDone, notifyRequester).
- Commits are authored as the user's git identity. Do not add `Co-Authored-By`, "Generated with" or any Claude attribution lines (user's global CLAUDE.md overrides tool reminders).
- Commit messages and docs in plain English. Before pushing, `git fetch && git pull --rebase --autostash`.

## Review Focus

1. A member requests another member's print by id (page, API, attachment download, SSE payload): expect 404 and no data. Tested in Task 5 and Task 11.
2. Two users move cards into the same slot concurrently, or the same column holds many cards: expect stable order, no duplicate position keys breaking ordering. Tested in Task 5.
3. ntfy server down, slow (10 s) or returns 500: expect the user action succeeds fast and an error is logged. Tested in Task 7.
4. Table edge cases: `qty` 0 or negative, `printedCount` above `qty`, removing a table column that rows have values for, print with both `quantity` and table rows: expect validation errors or sane totals, never NaN. Tested in Task 6.
5. Hostile uploads: filename `../../etc/passwd`, SVG with script, oversize file, mismatched mime: expect safe storage name, `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff` on non-raster types, 413 on oversize. Tested in Task 11.
6. Banned or deleted user with live session, and deleting a user who owns prints: expect session rejected; user deletion blocked while they own prints (disable instead). Tested in Task 4 and Task 12.

---

### Task 1: Scaffold, tooling, dev database

**Files:**
- Create: `mise.toml`, `package.json` (via create-next-app), `docker-compose.dev.yml`, `.env.example`, `.gitignore` additions, `vitest.config.ts`, `src/test/db.ts`, `src/test/smoke.test.ts`
- Modify: `next.config.ts` (`output: "standalone"`), `tsconfig.json` (strict)

**Interfaces:**
- Produces: `resetDb(): Promise<void>` in `src/test/db.ts` (truncates every table in `public`, restarts identities). Scripts in `package.json`: `dev`, `build`, `lint`, `typecheck`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed`.
- Env vars (all in `.env.example`): `DATABASE_URL`, `DATABASE_URL_TEST`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `APP_URL`, `UPLOAD_DIR`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `NTFY_SERVER_URL`, `NTFY_TOKEN`.

- [ ] **Step 1: Write `mise.toml`** with `[tools] node = "24"` and `pnpm = "12.27.0"`; run `mise install`; verify `mise exec -- node -v` prints v24.x and `mise exec -- pnpm -v` prints 12.27.0.
- [ ] **Step 2: Scaffold Next.js** in the repo root with `mise exec -- pnpm create next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm` (keep existing `docs/` and `mise.toml`). Add shadcn/ui (`pnpm dlx shadcn@latest init`), then runtime deps: `drizzle-orm postgres better-auth zod react-hook-form @hookform/resolvers @dnd-kit/core @dnd-kit/sortable fractional-indexing busboy sharp sonner lucide-react`; dev deps: `drizzle-kit vitest @playwright/test tsx @types/busboy prettier`.
- [ ] **Step 3: Write `docker-compose.dev.yml`** with service `db` (postgres:17, port 5432 for dev DB `printbacklog`, plus a second database `printbacklog_test` created by an init script mounted from `docker/init-test-db.sql`). Run `docker compose -f docker-compose.dev.yml up -d db`.
- [ ] **Step 4: Write failing test** `src/test/smoke.test.ts`: connect with `DATABASE_URL_TEST`, assert `select 1` returns 1 and `resetDb()` resolves. Run `mise exec -- pnpm vitest run src/test/smoke.test.ts`; expect FAIL (module missing).
- [ ] **Step 5: Implement `src/test/db.ts` and `vitest.config.ts`** (loads `.env.test`, alias `@`, `fileParallelism: false`, `setupFiles` none). Run the smoke test; expect PASS.
- [ ] **Step 6: Verify** `pnpm lint`, `pnpm typecheck`, `pnpm build` all pass.
- [ ] **Step 7: Commit** `git add -A && git commit -m "scaffold next app, mise tooling, dev database"`.

### Task 2: Schema, migrations, seed

**Files:**
- Create: `src/db/index.ts`, `src/db/schema/{auth,board,prints,notifications}.ts`, `src/db/schema/index.ts`, `drizzle.config.ts`, `scripts/seed.ts`, `src/db/schema/schema.test.ts`
- Generated: `drizzle/*`

**Interfaces:**
- Produces: `db` (Drizzle instance) and `type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]` from `src/db/index.ts`; every table from the spec's data model exported by name (`user`, `session`, `account`, `verification`, `userPermissions`, `boardColumns`, `printers`, `labels`, `printLabels`, `prints`, `printTableRows`, `attachments`, `comments`, `printEvents`, `notifications`, `appSettings`). Enums as `pgEnum`: `material`, `priority`, `printEventType`, `attachmentKind`, `userRole`.
- `seed(): Promise<void>` in `scripts/seed.ts`: idempotent; creates admin from `ADMIN_USERNAME`/`ADMIN_PASSWORD` (via Better Auth server API from Task 4 once it exists; until then inserts nothing for the admin), the four seed columns, the `app_settings` row.

- [ ] **Step 1: Write failing test** `schema.test.ts` against the test DB after `migrate()`: inserting a print with a non-existent `columnId` rejects (FK); inserting two `board_columns` with same `position` is allowed; `prints.quantity` default is 1; deleting a print row cascades to `print_table_rows`, `comments`, `attachments`; `print_events.printId` does not cascade (history survives soft delete). Run; expect FAIL.
- [ ] **Step 2: Implement schema files** exactly per the spec's data model (column names camelCase in TS, snake_case in SQL). `prints.position` is `text` collated `"C"`. Add indexes on `prints(requesterId)`, `prints(columnId, position)`, `printEvents(printId, createdAt)`, `notifications(recipientId, readAt)`.
- [ ] **Step 3: Generate and apply migration**: `pnpm db:generate && pnpm db:migrate`; tests apply migrations in `src/test/db.ts` via `drizzle-orm/postgres-js/migrator` (add `migrateTestDb()` and call from vitest global setup).
- [ ] **Step 4: Run schema test**; expect PASS.
- [ ] **Step 5: Implement `scripts/seed.ts`** and `db:seed` script (`tsx scripts/seed.ts`); run twice and confirm the row counts do not change.
- [ ] **Step 6: Commit** `git add -A && git commit -m "add database schema, migrations and seed"`.

### Task 3: Authorization and history diff (pure logic)

**Files:**
- Create: `src/server/authz.ts`, `src/server/history.ts`, `src/lib/schemas/print.ts`, `src/server/authz.test.ts`, `src/server/history.test.ts`

**Interfaces:**
- Produces in `authz.ts`: `type Permissions = { canCreate: boolean; canEditOwn: boolean; canDeleteOwn: boolean; canMove: boolean; canComment: boolean; canViewAll: boolean }`; `type Actor = { id: string; role: "admin" | "member"; permissions: Permissions }`; `type Action = "create" | "edit" | "delete" | "move" | "comment" | "view" | "admin"`; `can(actor: Actor, action: Action, print?: { requesterId: string }): boolean`; `visiblePrintsWhere(actor: Actor): SQL | undefined` (undefined for admin or `canViewAll`, else `eq(prints.requesterId, actor.id)` plus not soft-deleted handled by caller); `DEFAULT_MEMBER_PERMISSIONS: Permissions`; `class NotFoundError extends Error`; `class ForbiddenError extends Error`.
- Produces in `history.ts`: `type DiffEntry = { field: string; from: unknown; to: unknown }`; `diffPrint(before: PrintSnapshot, after: PrintSnapshot): DiffEntry[]` where `PrintSnapshot` is the editable print fields plus `labels: string[]` and `tableRows: { id: string; values: Record<string, unknown>; qty: number; printedCount: number }[]`. Table changes appear as `field: "table.row:<rowId>"` with `from: null` (added), `to: null` (removed) or both objects (changed); column list changes as `field: "table.columns"`.
- Produces in `schemas/print.ts`: zod `printInputSchema` and `type PrintInput` (title 1..200 chars, `sourceUrl` optional valid http(s) URL, `material`, `materialOther` required when material is `other`, `color`, `colorAnyOk`, `quantity` int 1..999, `priority`, `needBy` optional date, `labelIds`, `tableColumns` (max 8, unique keys), `tableRows` (max 100, `qty` int 1..999, `printedCount` int 0..qty)).

- [ ] **Step 1: Write failing authz tests** covering a matrix: admin can do everything on any print; member with defaults can create, edit/delete own, comment, cannot move, cannot view or edit others' prints; `canMove` true allows move on own print only unless `canViewAll`; `canViewAll` allows `view` but not `edit`/`delete` of others'; member `admin` action false. Include `visiblePrintsWhere` returns undefined for admin and a defined clause for default member. Run; expect FAIL.
- [ ] **Step 2: Implement `authz.ts`**; run tests; expect PASS.
- [ ] **Step 3: Write failing history tests**: color change yields `{field:"color",from:"black",to:"red"}`; identical snapshots yield `[]`; label add and remove; row added, removed, changed (qty 3 to 4); column removed; dates compare by value not identity.
- [ ] **Step 4: Implement `history.ts` and `schemas/print.ts`**; add schema tests: `printedCount > qty` rejected, `material: "other"` without `materialOther` rejected, qty 0 rejected, duplicate column keys rejected.
- [ ] **Step 5: Run `pnpm vitest run src/server src/lib`**; expect PASS. Commit `git commit -am "add authz rules, history diff and print schema"` (after `git add`).

### Task 4: Authentication and users

**Files:**
- Create: `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/app/api/auth/[...all]/route.ts`, `src/middleware.ts`, `src/server/session.ts`, `src/app/login/page.tsx`, `src/server/services/users.ts`, `src/server/services/users.test.ts`
- Modify: `scripts/seed.ts` (create admin through Better Auth)

**Interfaces:**
- Consumes: schema tables, `Actor`, `DEFAULT_MEMBER_PERMISSIONS`.
- Produces: `getActor(): Promise<Actor | null>` and `requireActor(): Promise<Actor>` in `session.ts` (reads session, loads `user_permissions`, rejects banned users); `createUser(admin: Actor, input: { username: string; password: string; name: string; role: "admin" | "member"; permissions?: Partial<Permissions> }): Promise<{ id: string }>`; `updatePermissions(admin: Actor, userId: string, p: Partial<Permissions>)`; `setUserBanned(admin: Actor, userId: string, banned: boolean)`; `resetPassword(admin: Actor, userId: string, newPassword: string)`; `deleteUser(admin: Actor, userId: string)` throws if the user owns prints.

- [ ] **Step 1: Write failing service tests** (test DB): member calling `createUser` throws `ForbiddenError`; admin creates member and a `user_permissions` row with defaults exists; `setUserBanned` true makes `getActor` for that user's session return null; `deleteUser` on a user who owns a print throws; username uniqueness is enforced case-insensitively. Run; expect FAIL.
- [ ] **Step 2: Implement `auth.ts`** with Better Auth: Drizzle adapter, `username` and `admin` plugins, `emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 }`, rate limit enabled, `trustedOrigins` from `APP_URL`, secure cookies when `APP_URL` starts with https, additional user fields `ntfyTopic`, `notifyPrefs`. Route handler via `toNextJsHandler`.
- [ ] **Step 3: Implement `users.ts`, `session.ts`, middleware** (redirect any non-`/login`, non-`/api/auth` path without a session cookie to `/login`; real validation stays in `requireActor`).
- [ ] **Step 4: Build `/login` page** (username, password, error state, no signup link). Update seed to create the admin via the Better Auth server API.
- [ ] **Step 5: Run tests; expect PASS.** Manual check: `pnpm db:seed && pnpm dev`, log in as seeded admin, confirm unauthenticated `/` redirects to `/login`.
- [ ] **Step 6: Commit** `git add -A && git commit -m "add authentication and user management"`.

### Task 5: Print service core (create, read, update, move, delete)

**Files:**
- Create: `src/server/services/prints.ts`, `src/server/services/prints.test.ts`, `src/server/services/events.ts`
- Test helpers: `src/test/factories.ts` (`makeUser(role, perms?)`, `makePrint(requesterId, overrides?)`)

**Interfaces:**
- Consumes: `can`, `visiblePrintsWhere`, `diffPrint`, `printInputSchema`, `Tx`.
- Produces in `events.ts`: `recordEvent(tx: Tx, e: { printId: string; actorId: string; type: PrintEventType; diff?: DiffEntry[]; meta?: Record<string, unknown> }): Promise<{ id: string }>`. (Notification fan-out is attached in Task 7; leave a single `afterRecord` hook call here.)
- Produces in `prints.ts`: `createPrint(actor: Actor, input: PrintInput): Promise<PrintDetail>` (placed first in the first column, last position); `getPrint(actor: Actor, id: string): Promise<PrintDetail>` (throws `NotFoundError` if missing, soft-deleted or not visible); `updatePrint(actor: Actor, id: string, input: PrintInput): Promise<PrintDetail>` (admin-only fields `printerId`, `estMinutes`, `estGrams` ignored for members); `movePrint(actor: Actor, id: string, to: { columnId: string; beforeId: string | null }): Promise<PrintDetail>` (needs `can(move)`; sets `completedAt` when entering an `isDone` column, clears it when leaving); `deletePrint(actor: Actor, id: string): Promise<void>` (soft delete); `listBoard(actor: Actor, filters: BoardFilters): Promise<{ columns: BoardColumn[] }>` where `BoardFilters = { q?: string; requesterId?: string; material?: Material; printerId?: string; labelId?: string; priority?: Priority; needsInfo?: boolean; includeArchived?: boolean }`.

- [ ] **Step 1: Write failing tests**: create writes one `created` event and returns the print in the first column; member A cannot `getPrint` member B's print (`NotFoundError`); admin can; `updatePrint` color change writes an `updated` event whose diff contains the color entry and an update with no changes writes no event; member without `canEditOwn` gets `ForbiddenError`; `movePrint` without `canMove` throws `ForbiddenError` and writes nothing; move writes `moved` event with `from`/`to` column ids; moving into the done column sets `completedAt`; `deletePrint` hides it from `listBoard` but history rows remain; `listBoard` for a default member returns only own prints, with `q` matching title and description case-insensitively.
- [ ] **Step 2: Add ordering tests** (Review Focus 2): 50 sequential moves to random slots keep `position` unique within a column and `listBoard` order equal to an in-memory reference; two concurrent `movePrint` calls to the same `beforeId` both succeed and produce distinct positions (retry on unique collision using `generateKeyBetween` from `fractional-indexing`, with a unique index on `(columnId, position)` added to the schema migration if absent).
- [ ] **Step 3: Run; expect FAIL.**
- [ ] **Step 4: Implement `events.ts` and `prints.ts`** (one transaction per mutation; actor checked first; visibility applied in every query via `visiblePrintsWhere`).
- [ ] **Step 5: Run `pnpm vitest run src/server/services/prints.test.ts`; expect PASS.**
- [ ] **Step 6: Commit** `git add -A && git commit -m "add print service with history events and ordering"`.

### Task 6: Table rows, duplicate, archive, needs-info

**Files:**
- Modify: `src/server/services/prints.ts` (table rows handled inside `createPrint`/`updatePrint`)
- Create: `src/server/services/print-actions.ts`, `src/server/services/print-actions.test.ts`

**Interfaces:**
- Produces: `setPrintedCount(actor: Actor, printId: string, rowId: string, printedCount: number): Promise<PrintDetail>`; `duplicatePrint(actor: Actor, id: string): Promise<PrintDetail>`; `setArchived(actor: Actor, id: string, archived: boolean): Promise<void>` (admin only); `sweepArchive(now?: Date): Promise<number>` (archives done cards older than `app_settings.archiveAfterDays`); `setNeedsInfo(actor: Actor, id: string, note: string | null): Promise<void>` (admin sets with note; the requester clearing it is done by commenting, see Task 10); `printProgress(print): { total: number; printed: number }` exported from `src/lib/progress.ts`.

- [ ] **Step 1: Write failing tests**: totals are sum of row `qty` when rows exist else `quantity`; `setPrintedCount` above `qty` throws a validation error, negative throws; removing a table column drops that key from every row's `values` and logs `table.columns` plus row diffs; a print with `quantity: 5` and 2 rows uses row totals; `duplicatePrint` creates a card in the first column with `printedCount` 0, same labels, same attachments rows (shared file), `duplicatedFromId` set, `duplicated` event on both prints; `sweepArchive` archives only done cards past the threshold and is idempotent; `setNeedsInfo` by a member throws `ForbiddenError`; `setPrintedCount` by a member throws `ForbiddenError` (only admin marks parts printed).
- [ ] **Step 2: Run; expect FAIL.** Implement; run; expect PASS.
- [ ] **Step 3: Commit** `git add -A && git commit -m "add table progress, duplicate, archive and needs-info"`.

### Task 7: Notifications, ntfy, live events

**Files:**
- Create: `src/server/notify/{fanout,ntfy,bus,recipients}.ts`, `src/app/api/events/route.ts`, `src/server/services/notifications.ts`, tests beside each, `src/test/ntfy-mock.ts`
- Modify: `src/server/services/events.ts` (call `fanout` inside the transaction), `prints.ts` (call `afterCommit` hook list)

**Interfaces:**
- Produces: `recipientsFor(event: PrintEvent, print: PrintRow, actorId: string): Promise<string[]>` (rules from spec: never the actor; admins for created/updated/commented/deleted/needs-info answered; requester for moves into a `notifyRequester` column, comments by others, needs-info set; honor `notifyPrefs`); `fanout(tx: Tx, event: PrintEvent, print: PrintRow, actorId: string): Promise<{ notificationIds: string[] }>`; `sendNtfy(userId: string, msg: { title: string; body: string; click: string; priority?: 1 | 2 | 3 | 4 | 5; tags?: string[] }): Promise<void>` (never throws; 3 s timeout; logs failures); `bus.emit(userId: string, payload: NotificationDTO)` and `bus.subscribe(userId: string, fn): () => void`; `listNotifications(actor: Actor, opts: { limit?: number; unreadOnly?: boolean }): Promise<NotificationDTO[]>`; `markRead(actor: Actor, ids: string[] | "all"): Promise<void>`; `GET /api/events` is an SSE stream of the actor's `NotificationDTO`s with a 25 s heartbeat comment.

- [ ] **Step 1: Write failing recipient tests** per rule above, including actor excluded, a member never notified about someone else's print, disabled pref suppresses.
- [ ] **Step 2: Write failing ntfy tests** against `ntfy-mock.ts` (local HTTP server): sends `POST {server}/{topic}` with `Title`, `Click`, `Tags` headers and bearer token when configured; user without `ntfyTopic` sends nothing; server returning 500 resolves without throwing; server delaying 10 s resolves in under 4 s (Review Focus 3).
- [ ] **Step 3: Write failing integration test**: Dad (member) creates a print → admin gets one notification row and one ntfy call; admin moves it into `Printing` → Dad gets a row and a call; Dad is not notified of his own actions.
- [ ] **Step 4: Run; expect FAIL.** Implement; run; expect PASS.
- [ ] **Step 5: Implement SSE route** and a test that a second user's events are never delivered on the first user's stream.
- [ ] **Step 6: Commit** `git add -A && git commit -m "add notifications, ntfy delivery and live event stream"`.

### Task 8: Board UI

**Files:**
- Create: `src/app/(app)/layout.tsx` (nav, bell placeholder, user menu), `src/app/(app)/page.tsx`, `src/components/board/{board,column,card,toolbar,move-menu}.tsx`, `src/app/(app)/actions.ts` (server actions `moveAction`, wrapping services), `src/components/board/board.test.tsx` (React Testing Library for card rendering)

**Interfaces:**
- Consumes: `listBoard`, `movePrint`, `printProgress`, `getActor`.
- Produces: `/` renders columns with cards per spec (title, requester name only for admin or `canViewAll`, material and color chip, priority and need-by badges, needs-info highlight, `printed/total` progress, estimate, image thumbnail). Toolbar state is in the URL query (`q`, `requester`, `material`, `printer`, `label`, `priority`, `needsInfo`). Column header shows count and sum of `estMinutes`/`estGrams`.

- [ ] **Step 1: Write failing component tests**: card shows `3/5` for rows summing to 5 with 3 printed; urgent badge; overdue need-by styled; requester name hidden for default member; drag handle absent and "Move to…" menu absent when `canMove` is false.
- [ ] **Step 2: Implement UI** with dnd-kit (optimistic reorder, revert and toast on server error) and the Move-to menu for touch.
- [ ] **Step 3: Run tests; expect PASS.** Manual: with dev server, seed two columns' worth of prints via a script and verify drag, filter and search in a browser (use the `run` skill).
- [ ] **Step 4: Commit** `git add -A && git commit -m "add kanban board"`.

### Task 9: Print form, material cards, table editor

**Files:**
- Create: `src/components/print-form/{print-form,material-picker,table-editor,color-field}.tsx`, `src/lib/materials.ts`, `src/app/(app)/prints/new/page.tsx`, `src/components/print-form/print-form.test.tsx`
- Modify: `src/app/(app)/actions.ts` (`createPrintAction`, `updatePrintAction`)

**Interfaces:**
- Produces: `MATERIALS: Record<Material, { label: string; blurb: string }>` with the exact blurbs from the spec's "Material picker copy"; `<PrintForm initial?: PrintInput mode: "create" | "edit" isAdmin: boolean />` using `printInputSchema` as resolver; the table editor edits `tableColumns` (add, rename, remove, optional unit) and `tableRows` (add, remove, qty, per-column value cell) and shows the running total.

- [ ] **Step 1: Write failing tests**: choosing "Other" reveals the text field and blocks submit when empty; all five materials and "No preference" render with their blurbs; table editor adds row, totals update; removing a column that has values asks for confirmation; admin-only fields (printer, estimates) render only when `isAdmin`; link field shows an Onshape icon for `cad.onshape.com` URLs and the Onshape location field is visible.
- [ ] **Step 2: Implement; run; expect PASS.** Attach the form to a dialog opened from the board's "New print" button and to `/prints/new`.
- [ ] **Step 3: Commit** `git add -A && git commit -m "add print form with material picker and table editor"`.

### Task 10: Print detail, history timeline, comments, needs-info

**Files:**
- Create: `src/app/(app)/prints/[id]/page.tsx`, `src/components/print/{history-timeline,comments,table-progress}.tsx`, `src/server/services/comments.ts`, `src/server/services/comments.test.ts`

**Interfaces:**
- Produces: `addComment(actor: Actor, printId: string, body: string): Promise<CommentDTO>` (needs `can(comment)` and visibility; if the print is `needsInfo` and the actor is the requester, clears it and records `needs_info_cleared`); `editComment(actor, commentId, body)` (author only); `listHistory(actor: Actor, printId: string): Promise<HistoryItemDTO[]>` (events with actor name and diff).

- [ ] **Step 1: Write failing tests**: member cannot comment on a non-visible print (`NotFoundError`); comment writes a `commented` event; requester comment clears needs-info; non-author edit throws; history lists newest first with diffs; history of a soft-deleted print is still readable by admin only.
- [ ] **Step 2: Implement services and page** (detail view with duplicate, archive (admin), delete, set needs-info (admin) actions; history renders "Color: black → red", `Moved: Backlog → Printing`, table row diffs readable).
- [ ] **Step 3: Run; expect PASS.** Commit `git add -A && git commit -m "add print detail, history and comments"`.

### Task 11: Attachments

**Files:**
- Create: `src/server/services/attachments.ts`, `src/app/api/prints/[id]/attachments/route.ts`, `src/app/api/attachments/[id]/route.ts`, `src/components/print/attachments.tsx`, tests

**Interfaces:**
- Produces: `saveAttachment(actor: Actor, printId: string, file: { filename: string; mime: string; stream: Readable }): Promise<AttachmentDTO>` (streams to `UPLOAD_DIR/<uuid>`, 50 MB limit, kind `image` for jpeg/png/webp/gif else `model` for `.stl .3mf .step .stp .obj .f3d`; anything else rejected; images get a `<uuid>.thumb.webp` via sharp); `removeAttachment(actor, id)`; `getAttachmentStream(actor, id, variant?: "thumb")`. Download route sets `Content-Disposition: attachment` for every non-raster type, `X-Content-Type-Options: nosniff`, and re-checks visibility.

- [ ] **Step 1: Write failing tests** (Review Focus 1 and 5): filename `../../etc/passwd` stores under a uuid and keeps the original only as display name (sanitized); `.svg` and `.html` rejected; 51 MB stream rejected with 413 and no partial file left; member B gets 404 on member A's attachment; admin can download; deleting a print leaves files but removal of an attachment deletes the file when no other row references it (duplicates share files).
- [ ] **Step 2: Implement with busboy; run; expect PASS.**
- [ ] **Step 3: Wire drop zone into form and detail page.** Commit `git add -A && git commit -m "add attachments"`.

### Task 12: Settings and admin pages

**Files:**
- Create: `src/app/(app)/settings/page.tsx`, `src/app/(app)/admin/{page,users,columns,printers,labels,settings}/...`, `src/server/services/{columns,printers,labels,settings}.ts` + tests, `src/components/notifications/bell.tsx`

**Interfaces:**
- Produces (all admin-only, throw `ForbiddenError` otherwise): `createColumn/renameColumn/reorderColumns(ids: string[])/updateColumnFlags/deleteColumn` (delete throws if column holds any non-deleted print); `createPrinter/setPrinterActive`; `createLabel/deleteLabel`; `updateAppSettings({ archiveAfterDays, ntfyServerUrl, ntfyToken })`. User-level: `updateMyNotifyPrefs(actor, { ntfyTopic, prefs })`, `changeMyPassword` via Better Auth client, `sendTestNtfy(actor)`.

- [ ] **Step 1: Write failing service tests**: member forbidden on each admin function; `deleteColumn` with cards throws; `reorderColumns` persists order; only one `isDone` column semantics not required (multiple allowed); `updateAppSettings` rejects `archiveAfterDays < 1`.
- [ ] **Step 2: Implement services and pages** (users page: create, reset password, role, ban, permission toggles; bell dropdown fed by `listNotifications` plus `EventSource('/api/events')`, unread count, mark all read).
- [ ] **Step 3: Run; expect PASS.** Manual: create a user "dad" with `canMove` off and confirm the board hides drag.
- [ ] **Step 4: Commit** `git add -A && git commit -m "add settings, admin pages and notification bell"`.

### Task 13: Archive page and sweep

**Files:**
- Create: `src/app/(app)/archive/page.tsx`, `src/instrumentation.ts`
- Modify: `src/app/(app)/page.tsx` (calls `sweepArchive()` before listing, non-blocking on failure)

**Interfaces:**
- Consumes: `listBoard` with `includeArchived`, `setArchived`, `sweepArchive`.
- Produces: `/archive` list view with the same filters and a Restore action (admin); hourly `setInterval(sweepArchive)` registered in `register()` of `instrumentation.ts` only when `process.env.NEXT_RUNTIME === "nodejs"`.

- [ ] **Step 1: Write failing test** that `listBoard` excludes archived by default and includes them with `includeArchived: true`, and that a member only sees their own archived prints.
- [ ] **Step 2: Implement; run; expect PASS.** Commit `git add -A && git commit -m "add archive page and scheduled sweep"`.

### Task 14: Production Docker and docs

**Files:**
- Create: `Dockerfile`, `docker-compose.yml`, `docker/entrypoint.sh`, `README.md`
- Modify: `.env.example`

**Interfaces:**
- Produces: compose stack `app` + `db` with volumes `pgdata` and `uploads`; entrypoint runs migrations and seed, then `node server.js`; healthcheck `GET /api/health` (add route returning `{ ok: true }` after `select 1`).

- [ ] **Step 1: Write Dockerfile** (multi-stage, `node:24-alpine`, pnpm via corepack pinned to 12.27.0, standalone output, non-root user, `sharp` native deps) and compose file; `docker compose up --build -d`.
- [ ] **Step 2: Verify**: `curl -fsS localhost:3000/api/health` returns `{"ok":true}`; log in with seeded admin; `docker compose restart` and confirm data and an uploaded file persist.
- [ ] **Step 3: Write README**: quick start, env table, backup (`pg_dump` plus uploads volume), reverse proxy notes (`BETTER_AUTH_URL`, `APP_URL` https, forwarded headers, `client_max_body_size 60m`), ntfy setup, adding the board's first users.
- [ ] **Step 4: Commit** `git add -A && git commit -m "add production docker stack and readme"`.

### Task 15: End-to-end tests

**Files:**
- Create: `playwright.config.ts`, `e2e/permissions.spec.ts`, `e2e/print-lifecycle.spec.ts`, `e2e/helpers.ts`, `e2e/ntfy-mock.ts`

**Interfaces:**
- Consumes: the running app on the test DB with a mock ntfy server on a local port, seeded admin.

- [ ] **Step 1: Write `permissions.spec.ts`**: admin creates `dad` with `canMove` off; dad logs in and sees an empty board; dad creates a print with a two-row table and an image; dad's card shows no drag handle and no move menu; admin sees the card with requester name; direct URL `/prints/<id>` as a second member returns the 404 page.
- [ ] **Step 2: Write `print-lifecycle.spec.ts`**: admin drags the card to Printing; history shows the move; mock ntfy received a call for dad's topic; dad's bell shows one unread and live-updates without reload; dad edits color and history shows `black → red`; admin sets needs-info, dad comments and flag clears; duplicate creates a card in Backlog; marking Done and running the sweep with `archiveAfterDays=0` moves the card to `/archive`.
- [ ] **Step 3: Run `pnpm test:e2e`; expect all PASS.** Fix any failures found in earlier tasks.
- [ ] **Step 4: Run full gate** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`; expect all green.
- [ ] **Step 5: Commit** `git add -A && git commit -m "add end-to-end tests"`.

---

## Self-review notes

- Spec coverage: auth/users/permissions (T3, T4, T12), board/columns/filters (T5, T8, T12), form/materials/table (T9, T6), history (T3, T5, T10), comments/needs-info (T10), ntfy + bell + SSE (T7, T12), attachments (T11), estimates/printer (T5 admin-only fields, T12), duplicate/archive (T6, T13), Docker/reverse proxy (T14), E2E (T15). Spoolman, Trello import, 2FA are v2/not in this plan per spec.
- Names used across tasks (`Actor`, `Tx`, `PrintInput`, `PrintDetail`, `recordEvent`, `fanout`, `sweepArchive`, `printProgress`) are defined in the Interfaces block of the first task that produces them.
