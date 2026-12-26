#!/bin/sh
set -eu
cd "$(dirname "$0")/../../../.."
umask 077
domain=${1:-}
if ! printf '%s\n' "$domain" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$' || [ "$(printf '%s' "$domain"|wc -l)" -ne 0 ]; then
  echo 'Use a lowercase public DNS hostname, such as family.example.org' >&2
  exit 2
fi
docker compose version >/dev/null
docker info >/dev/null
command -v curl >/dev/null
if [ -e .env ]; then
  [ "$(cat .env)" = "DOMAIN=$domain" ] || { echo "Existing .env differs. Check which deployment is here." >&2; exit 2; }
else
  (set -C; printf 'DOMAIN=%s\n' "$domain" > .env)
fi
export DOMAIN="$domain"
docker compose -f compose.cloud.yaml config -q
docker compose -f compose.cloud.yaml up -d --build --wait
./check.sh "https://$domain"
echo "Demo ready at https://$domain/demo"
echo 'Owner only, in a private terminal for first setup:'
echo 'docker compose -f compose.cloud.yaml exec -T app cat private/admin-link.txt'
