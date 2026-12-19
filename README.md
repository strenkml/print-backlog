# Print Backlog

A small self-hosted board for tracking 3D prints. It replaces a shared Trello board: a kanban of prints, a login per person, and each person sees only their own prints (admins see everything). Every edit is kept in a history, and people hear about changes through an in-app bell and optional [ntfy](https://ntfy.sh) push notifications.

## What it does

- **Board:** drag cards between admin-editable columns (Backlog, Ready, Printing, Done by default). New and reprinted prints land in the column marked "New prints start here" (Ready by default; change it under Admin > Columns). Search and filter by requester, material, printer, label, priority or needs-info.
- **Print form:** title, link or Onshape location, material (PLA, PETG, TPU, ASA, ABS, other or no preference, each with a short description), color, quantity, priority, need-by date, labels, and photos or model files (STL, 3MF, STEP, OBJ, F3D).
- **Checklist table:** for prints with several sizes, add your own columns (length, width, ...) and a quantity per row. Admins tick off how many of each row are printed, and the card shows progress.
- **Permissions:** per user. For example, Dad can add, edit and delete his own prints but not move cards.
- **History:** every change is recorded and shown as "Color: black → red".
- **Comments and needs-info:** an admin can ask the requester a question; replying clears the flag.
- **Reprint:** copies a print into the first column.
- **Archive:** done prints are archived after a set number of days; admins can restore them.
- **Notifications:** in-app bell (live) and ntfy push, with per-user switches.

## Quick start (Docker)

You need Docker with the compose plugin.

```sh
git clone https://github.com/strenkml/print-backlog.git
cd print-backlog
cp .env.example .env
```

Edit `.env` and set at least:

| Variable | What to put |
| --- | --- |
| `POSTGRES_PASSWORD` | Any long password. Used only between the app and its database. |
| `BETTER_AUTH_SECRET` | A long random string: `openssl rand -base64 48` |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | The first admin. Password must be 12+ characters. |
| `APP_URL` | The address you type in the browser, for example `http://192.168.1.20:3000`. |

Then:

```sh
docker compose up --build -d
```

Open `APP_URL` and sign in as the admin. On every start the app applies database migrations and makes sure the default columns and the first admin exist (it never overwrites an existing user).

### Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | required | |
| `BETTER_AUTH_SECRET` | required | Signs sessions. Changing it signs everyone out. |
| `ADMIN_USERNAME` | `admin` | Created only if no user with this name exists. |
| `ADMIN_PASSWORD` | required | Only used when creating the first admin. Change it in the app afterwards. |
| `APP_URL` | `http://localhost:3000` | Public address. Must match what the browser uses, or sign-in is refused. An `https://` value turns on secure cookies. |
| `APP_PORT` | `3000` | Port published on the host. |
| `TZ` | `UTC` | Timezone for dates and times the server shows, as an [IANA name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones) like `America/Chicago`. |
| `NTFY_SERVER_URL`, `NTFY_TOKEN` | empty | Defaults for push. Admin > Settings overrides them. |

### First users

1. Sign in as the admin and open **Admin > Users**.
2. Add a user (username, display name, and a temporary password of 12+ characters). Members start with: add, edit own, delete own, comment. Moving cards and seeing everyone's prints are off.
3. Tick the boxes under their name to change what they can do. Changes apply immediately.
4. Share the address and the temporary password. At first sign-in they choose their own password, then get the chance to add a passkey or two-factor sign-in. Setting a new password for someone else later makes it temporary again.

Disabling a user signs them out at once. A user who owns prints cannot be deleted, only disabled.

### Two-factor sign-in and passkeys

Each person can turn these on under **Settings**. Two-factor uses a code from any authenticator app (Authy, Google Authenticator, 1Password) and gives backup codes. A passkey signs in without a password and skips the code. Passkeys are tied to the hostname in `APP_URL`, so they only work on `localhost` or over `https://`, and they stop working if that hostname changes.

### ntfy push

1. Admin > Settings: set the ntfy server (`https://ntfy.sh`, or your own) and an access token if the server needs one.
2. Each person opens **Settings**, turns on **Push notifications (ntfy)** and saves. The app makes a private topic named `print-backlog-{username}-{random}`; subscribe to it in the ntfy app, then press **Send test push**. Turning push off clears the topic. The Settings page also has step-by-step instructions for installing and subscribing in the ntfy app, using your server address.

## Unraid (or any host with an external database)

The image is published to GitHub Container Registry on every push to `main`: `ghcr.io/strenkml/print-backlog:latest`. If the package is private, make it public in the GitHub package settings, or run `docker login ghcr.io` on the Unraid box first.

You need a **PostgreSQL 17** server the container can reach (another Unraid container, or any host). Create a database and a user that owns it:

```sql
CREATE USER printbacklog WITH PASSWORD 'choose-a-password';
CREATE DATABASE printbacklog OWNER printbacklog;
```

Then add a container in the Unraid Docker tab (Add Container):

| Field | Value |
| --- | --- |
| Repository | `ghcr.io/strenkml/print-backlog:latest` |
| Network type | Bridge |
| Port (container 3000) | Host port of your choice, for example `3000` |
| Path (container `/data/uploads`) | `/mnt/user/appdata/print-backlog/uploads`, access mode Read/Write |

Variables to add:

| Variable | Required | Value |
| --- | --- | --- |
| `DATABASE_URL` | yes | `postgres://printbacklog:PASSWORD@DB_HOST:5432/printbacklog`. `DB_HOST` is the Unraid IP or the database container's address. URL-encode special characters in the password (`@` becomes `%40`, `/` becomes `%2F`). |
| `BETTER_AUTH_SECRET` | yes | A long random string: `openssl rand -base64 48`. Changing it signs everyone out. |
| `APP_URL` | yes | The address you type in the browser, for example `http://192.168.1.20:3000` or `https://prints.example.com`. It must match exactly, or sign-in is refused. An `https://` value turns on secure cookies. |
| `ADMIN_USERNAME` | yes, first start | Name of the first admin. Created only if no user with that name exists. |
| `ADMIN_PASSWORD` | yes, first start | Password for the first admin, 12+ characters. Ignored once the admin exists; change it in the app afterwards. |
| `NTFY_SERVER_URL`, `NTFY_TOKEN` | no | Defaults for push. Admin > Settings overrides them. |
| `TZ` | no | Timezone, e.g. `America/Chicago`. Defaults to UTC. |

`BETTER_AUTH_URL` is optional and defaults to `APP_URL`. `UPLOAD_DIR` is already `/data/uploads` in the image; leave it.

On start the container applies database migrations, creates the default columns and the first admin, then serves on port 3000. The Docker tab shows it as healthy once `/api/health` answers.

**Upload folder permissions.** The app runs as user `node` (uid 1000), but Unraid creates appdata folders as `nobody` (uid 99). If uploads fail with a permission error, run this once in the Unraid terminal:

```sh
mkdir -p /mnt/user/appdata/print-backlog/uploads
chown -R 1000:1000 /mnt/user/appdata/print-backlog
```

Alternatively, leave the folder owned by `nobody` and run the container as that user instead. Turn on Advanced View in the container settings and add `--user 99:100` to **Extra Parameters**. If Docker created the folder as root (it does this when the host path did not exist), run `chown -R 99:100` on it once. The app only writes to the upload folder, so a read-only app directory is fine.

**Updating.** Use Check for Updates and Apply Update in the Docker tab. Migrations run on start. Back up the database first.

**Backups.** Back up the `appdata/print-backlog/uploads` folder and dump the database with `pg_dump` from wherever Postgres runs.

For internet access put a reverse proxy in front (see below) and set `APP_URL` to the public `https://` address.

## Putting it on the internet

Run it behind a reverse proxy that terminates HTTPS, and set `APP_URL` to the public `https://` address.

- The proxy must pass `Host` and set `X-Forwarded-For` to the real client address (overwrite it, don't append to a value from the client). Sign-in rate limiting uses that address.
- Allow uploads up to 50 MB. nginx: `client_max_body_size 60m;`. Caddy has no default limit.
- Live notifications use a long-lived response (`/api/events`). Turn off response buffering for it. nginx: `proxy_buffering off;` (the app also sends `X-Accel-Buffering: no`).
- Only the app port needs to be reachable; the database is not published.

Minimal nginx location:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 60m;
    proxy_buffering off;
}
```

Sign-in is limited to 5 attempts a minute per address. There is no public sign-up; only admins create accounts.

## Backups

Two things hold your data: the database and the uploads volume.

```sh
# database
docker compose exec -T db pg_dump -U printbacklog printbacklog > printbacklog-$(date +%F).sql

# uploads (photos and model files)
docker run --rm -v print-backlog-prod_uploads:/data -v "$PWD":/backup alpine \
  tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

Restore the database with `docker compose exec -T db psql -U printbacklog printbacklog < dump.sql` into an empty database, and untar the uploads into the volume.

## Updating

```sh
git pull
docker compose up --build -d
```

Migrations run automatically on start. Take a backup first.

## Development

Tools are pinned with [mise](https://mise.jdx.dev) (`mise.toml`: Node 24, pnpm 12.27.0).

```sh
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d   # Postgres on :5433, plus a _test database
mise exec -- pnpm install
mise exec -- pnpm db:migrate && mise exec -- pnpm db:seed
mise exec -- pnpm dev                            # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `pnpm test` | Vitest unit and service tests (real Postgres, `_test` database). |
| `pnpm test:e2e` | Playwright end-to-end tests. Builds the app, resets the `_test` database, starts a mock ntfy server, and drives your installed Google Chrome (set `E2E_BUNDLED_BROWSER=1` to use Playwright's own browser after `pnpm exec playwright install chromium`). Don't run it at the same time as `pnpm test`: both use the `_test` database. |
| `pnpm lint` / `pnpm typecheck` | ESLint and TypeScript. |
| `pnpm db:generate` | Create a migration after changing `src/db/schema`. |

All authorization lives in `src/server/authz.ts` and the services in `src/server/services/`. Client-side checks only hide buttons. A print you may not see answers 404, never 403.

## Not built yet

- Spoolman: show filament in stock next to the material and color pickers.
- Two-factor sign-in.
