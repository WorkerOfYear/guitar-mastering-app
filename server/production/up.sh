#!/usr/bin/env bash
# Puts this checkout into production — run from main after merging (CLAUDE.md):
#   bash server/production/up.sh
# Builds the app into $GUITAR_DIR/web/dist and the API (dist-api/api.js) into $GUITAR_DIR/api, builds and (re)starts all
# production services, checks that this build is served and the API answers.
# Env: GUITAR_DIR (default /srv/guitar). Uses node from the server if it's there, else node:22 in docker.
set -euo pipefail
cd "$(dirname "$0")/../.."
export GUITAR_DIR="${GUITAR_DIR:-/srv/guitar}"

STEPS='[ -d node_modules ] && [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci
npm run build && npm run build:api'
if command -v npm >/dev/null; then
  bash -ec "$STEPS"
else
  docker run --rm -v "$PWD:/app" -w /app node:22-alpine sh -ec "$STEPS"
fi

VERSION="$(git rev-parse --short HEAD) $(date -u +%FT%TZ)"
echo "$VERSION" > dist/version.txt

mkdir -p "$GUITAR_DIR/web" "$GUITAR_DIR/api" "$GUITAR_DIR/data" "$GUITAR_DIR/audio" "$GUITAR_DIR/score"
chown 1000:1000 "$GUITAR_DIR/score" 2>/dev/null || true
[ -f "$GUITAR_DIR/.env" ] || echo "ВНИМАНИЕ: нет $GUITAR_DIR/.env — без APP_PASSWORD войти не получится (README.md)" >&2
# The app: copy next to the live one, then swap, so a half-copied build is never served.
WEB="$GUITAR_DIR/web"
cp server/Caddyfile "$WEB/Caddyfile"
rm -rf "$WEB/dist.new" && cp -r dist "$WEB/dist.new"
rm -rf "$WEB/dist.old" && { [ ! -d "$WEB/dist" ] || mv "$WEB/dist" "$WEB/dist.old"; }
mv "$WEB/dist.new" "$WEB/dist"
rm -rf "$GUITAR_DIR/api"/* && cp -r dist-api/. "$GUITAR_DIR/api/"
# The VPN proxy the services go out through (server/egress); its network must exist first.
bash server/egress/up.sh
(cd server/production && docker compose up -d --build >/dev/null && docker restart guitar-api guitar-web >/dev/null)

for _ in $(seq 20); do
  if [ "$(curl -fsS http://127.0.0.1:8791/api/health 2>/dev/null || true)" = "ok" ] &&
    [ "$(curl -fsS http://127.0.0.1:8791/version.txt 2>/dev/null || true)" = "$VERSION" ]; then
    echo "OK: production поднят с $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 1
done
echo "ОШИБКА: сайт или API не отвечает. Смотри: cd server/production && docker compose ps && docker compose logs --tail 50" >&2
exit 1
