#!/usr/bin/env bash
# Production builds migrate the database first. Previews never touch it.
set -euo pipefail
# Vercel's Neon integration names the direct connection DATABASE_URL_UNPOOLED.
export DIRECT_URL="${DIRECT_URL:-${DATABASE_URL_UNPOOLED:-${DATABASE_URL:-}}}"
if [ "${VERCEL_ENV:-}" = "production" ]; then npx prisma migrate deploy; fi
npx next build
