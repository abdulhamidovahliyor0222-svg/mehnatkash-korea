#!/usr/bin/env bash
# Deploy Mehnatkash Korea (separate worker + D1). Idempotent. Secrets are piped via stdin, never printed.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"; cd "$DIR"
WR="npx --no-install wrangler"
DB=mehnatkash-korea
[ -s secrets/bot_token ] || { echo "missing secrets/bot_token" >&2; exit 2; }
[ -s secrets/webhook_secret ] || { umask 077; python3 -c "import secrets; print(secrets.token_urlsafe(32))" > secrets/webhook_secret; }

echo "1/6 build (schema + geo)"; python3 scripts/build_schema.py
echo "2/6 tests"; node --test test/*.test.mjs 2>&1 | tail -5   # glob, not the directory (Node 24 resolves test/ as a module)

echo "3/6 D1 database"
id=$($WR d1 list --json 2>/dev/null | python3 -c "import json,sys; d=[x for x in json.load(sys.stdin) if x.get('name')=='$DB']; print(d[0]['uuid'] if d else '')")
if [ -z "$id" ]; then
  $WR d1 create "$DB" >/dev/null
  id=$($WR d1 list --json | python3 -c "import json,sys; print([x for x in json.load(sys.stdin) if x.get('name')=='$DB'][0]['uuid'])")
fi
python3 - "$id" <<'PY'
import re, sys
p = "wrangler.toml"; s = open(p).read()
s = re.sub(r'database_id = "[^"]*"', f'database_id = "{sys.argv[1]}"', s, count=1)
open(p, "w").write(s)
PY
$WR d1 execute "$DB" --remote --file schema.sql -y >/dev/null
echo "   database $id ready"

echo "4/6 deploy"
out=$($WR deploy 2>&1)
url=$(printf %s "$out" | grep -oE 'https://[a-z0-9.-]+\.workers\.dev' | head -1)
[ -n "$url" ] || { printf %s "$out" | tail -20; echo "could not find the workers.dev URL" >&2; exit 1; }
echo "$url" > .deployed_url; echo "   $url"

echo "5/6 secrets (piped, not printed)"
put() { $WR secret put "$1" >/dev/null; echo "   $1 set"; }
tr -d '\n' < secrets/bot_token      | put BOT_TOKEN
tr -d '\n' < secrets/webhook_secret | put WEBHOOK_SECRET
for k in WORK24_API_KEY SARAMIN_API_KEY DATA_GO_KR_KEY; do
  f="secrets/$(echo "$k" | tr 'A-Z' 'a-z')"; [ -s "$f" ] && tr -d '\n' < "$f" | put "$k" || true
done

echo "6/6 telegram + health"
python3 scripts/tg_setup.py "$url"
curl -fsS -A "MehnatkashKoreaDeploy/1.0" "$url/health"; echo
