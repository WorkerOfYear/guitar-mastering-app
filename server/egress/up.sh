#!/usr/bin/env bash
# Starts (or restarts, after the VPN file changed) the proxy and shows where traffic now leaves:
#   bash server/egress/up.sh
# The stand's and production's up.sh run it first, since their services join its network.
set -euo pipefail
cd "$(dirname "$0")"
export EGRESS_DIR="${EGRESS_DIR:-/srv/egress}"
CORE="${HIDDIFY_CORE:-/usr/local/bin/hiddify-core}"
[ -x "$CORE" ] || { echo "ОШИБКА: нет $CORE — поставь hiddify-core (README.md)" >&2; exit 1; }
[ -d "$EGRESS_DIR" ] || { sudo mkdir -p "$EGRESS_DIR" && sudo chmod 700 "$EGRESS_DIR"; }

docker compose up -d --build --force-recreate >/dev/null

# Through the proxy: the address the internet sees, and the sites the app needs.
check='
import sys, time, urllib.request
o = urllib.request.build_opener(urllib.request.ProxyHandler({"http": "http://127.0.0.1:3128", "https": "http://127.0.0.1:3128"}))
def get(u):
    try:
        r = o.open(u, timeout=15); return r.status, r.read().decode(errors="replace").strip()
    except urllib.error.HTTPError as e: return e.code, ""
    except Exception as e: return None, type(e).__name__
for _ in range(15):
    s, ip = get("https://api.ipify.org")
    if s == 200: break
    time.sleep(2)
print("выход в интернет с адреса:", ip if s == 200 else f"нет ({ip})")
for u in ("https://api.telegram.org", "https://www.youtube.com", "https://www.instagram.com"):
    s, err = get(u); print(f"  {u}: {s or err}")
'
sleep 2
docker logs egress 2>&1 | grep '^egress:' | tail -3
docker exec egress python -c "$check"
