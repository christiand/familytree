#!/bin/sh
set -eu
origin=${1:-http://localhost:3000}
status(){
  curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$origin$1"
}
i=0
until [ "$(status /)" = 200 ]; do
  i=$((i+1))
  [ "$i" -lt 24 ] || { echo 'Check DNS, firewall and proxy logs.' >&2; exit 1; }
  sleep 5
done
for url in /demo /app.js /style.css /api/setup-status; do
  [ "$(status "$url")" = 200 ] || { echo "Failed to load $url" >&2; exit 1; }
done
for url in /api/tree /api/admin /api/image/unknown/preview; do
  [ "$(status "$url")" = 401 ] || { echo "Expected anonymous denial for $url" >&2; exit 1; }
done
echo "Public pages and anonymous access checks passed at $origin"
