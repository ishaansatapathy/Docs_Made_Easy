#!/bin/sh
# Runs on the server, in the folder "docs": builds what was just sent (next) and starts it. If it does not work, the version before comes back.
set -eu
for name in SITE DATABASE_URL GOOGLE_ID GOOGLE_SECRET; do
  grep -q "^$name=." .env || { echo "$name is missing in docs/.env on the server."; exit 1; }
done
grep -Eq '^SITE=https://[^/ ]+/?$' .env || { echo 'SITE has to look like https://example.com'; exit 1; }
chmod 600 .env
run() { RULES=$(cksum < site/deploy/Caddyfile | tr -d ' ') docker compose --env-file .env -f site/deploy/compose.yml up -d --wait --remove-orphans "$@"; }
rm -rf before
[ ! -d site ] || mv site before
mv next site
if run --build; then
  docker image prune -f >/dev/null
  echo 'It runs.'
  exit 0
fi
docker compose --env-file .env -f site/deploy/compose.yml logs --tail 40 site || true
if [ -d before ]; then
  rm -rf broken
  mv site broken
  mv before site
  run --build && echo 'The new version did not start. The one before runs again.'
fi
exit 1
