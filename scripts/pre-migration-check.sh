#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/apps/web"

printf '\n== Installing locked dependencies ==\n'
npm ci
printf '\n== Generating Prisma client ==\n'
npx prisma generate --config prisma7.config.ts
printf '\n== Running automated tests ==\n'
npm test
printf '\n== Running ESLint ==\n'
npm run lint
printf '\n== Building production application ==\n'
npm run build
printf '\nAll pre-migration checks passed. Live Neon PostgreSQL, Neon Object Storage and Render checks remain post-deployment.\n'
