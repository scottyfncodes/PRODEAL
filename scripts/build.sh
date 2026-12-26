#!/usr/bin/env bash
# Production migrates the database once the build has worked, so a broken build never touches it.
# Previews never migrate.
set -euo pipefail
# Vercel's Neon integration names the direct connection DATABASE_URL_UNPOOLED.
export DIRECT_URL="${DIRECT_URL:-${DATABASE_URL_UNPOOLED:-${DATABASE_URL:-}}}"
npx next build
if [ "${VERCEL_ENV:-}" = "production" ]; then npx prisma migrate deploy; fi
