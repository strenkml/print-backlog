#!/bin/sh
# Applies database migrations, makes sure the default columns and first admin exist, then starts the app.
set -e
node tools/migrate.mjs
node tools/seed.mjs
exec node server.js
