#!/bin/sh
set -e
mkdir -p "$DATA_DIR/uploads"
npx prisma migrate deploy
# Creates the coach account and the modules on the first start only
if [ -n "$COACH_EMAIL" ]; then npx tsx prisma/seed.ts; fi
exec npx next start
