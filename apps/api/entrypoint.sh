#!/bin/sh
# entrypoint.sh — runs migrations and seed before starting the API server.
# Executed as the Docker CMD so the container always starts with a current schema.

set -e

echo "🔄  Running database migrations..."
# node-pg-migrate reads DATABASE_URL from the environment via database.json
npx node-pg-migrate -m apps/api/migrations up

echo "🌱  Seeding initial data..."
# Seed is idempotent (ON CONFLICT DO NOTHING), safe to run on every startup
npx ts-node --project apps/api/tsconfig.json apps/api/src/db/seed.ts

echo "🚀  Starting API server..."
exec npx ts-node-dev \
  --respawn \
  --transpile-only \
  --project apps/api/tsconfig.json \
  apps/api/src/index.ts
