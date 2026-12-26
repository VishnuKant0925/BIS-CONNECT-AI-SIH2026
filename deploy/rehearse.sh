#!/usr/bin/env bash
# An isolated Linux CI job. Never connect it to a shared database or existing Compose project.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Linux || -n "${DOCKER_HOST:-}" || "$(docker context show)" != default ]]; then
  echo "Use an isolated Linux runner with a local default engine" >&2
  exit 2
fi
work=$(mktemp -d)
export BIS_SECRET_DIR="$work/secrets"
mkdir "$BIS_SECRET_DIR"
export BIS_ORIGIN="https://localhost:18443" BIS_PORT=18443
export EDITOR_ACCOUNT="" REVIEWER_ACCOUNT=""
project="bischeck-$(openssl rand -hex 8)"
dc() { docker compose -f compose.yaml --env-file /dev/null --project-name "$project" "$@"; }
cleanup(){
  dc down --volumes --remove-orphans
  if [[ "$work" == /tmp/tmp.* && -d "$work/secrets" ]]; then
    rm -f -- "$work"/secrets/{owner,runtime,editor,reviewer,rate,fullchain.pem,private.key,invites} "$work"/{curl.conf,db.dump,reply}
    rmdir "$work/secrets" "$work"
  fi
}
trap cleanup EXIT
for key in owner runtime editor reviewer rate; do openssl rand -hex 32 > "$BIS_SECRET_DIR/$key"; done
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' \
  -keyout "$BIS_SECRET_DIR/private.key" -out "$BIS_SECRET_DIR/fullchain.pem" 2>/dev/null
pass=$(openssl rand -hex 24)
printf 'trial:%s\n' "$(printf '%s\n' "$pass" | openssl passwd -6 -stdin)" > "$BIS_SECRET_DIR/invites"
printf 'user = "trial:%s"\n' "$pass" > "$work/curl.conf"
unset pass
# The temporary parent is 0700. File-based Compose mounts retain the host file mode.
chmod 0444 "$BIS_SECRET_DIR"/*
dc config --quiet
dc up --build -d --scale api=2
call(){
 curl --silent --show-error --max-time 15 --cacert "$BIS_SECRET_DIR/fullchain.pem" \
    --output "$work/reply" --write-out '%{http_code}' "$@"
}
for _ in {1..60}; do
  if [[ "$(call "$BIS_ORIGIN/" 2>/dev/null || true)" == 401 ]]; then break; fi
  sleep 2
done
[[ "$(call "$BIS_ORIGIN/")" == 401 ]]
[[ "$(call --config "$work/curl.conf" "$BIS_ORIGIN/")" == 200 ]]
[[ "$(call --config "$work/curl.conf" "$BIS_ORIGIN/api/coverage")" == 200 ]]
node -e 'const report=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));if(report.products!==0||report.guides!==0)process.exit(1)' "$work/reply"
[[ "$(call --config "$work/curl.conf" "$BIS_ORIGIN/api/admin")" == 401 ]]
[[ "$(call --config "$work/curl.conf" "$BIS_ORIGIN/api/metrics")" == 404 ]]
# This SQL runs in the randomly named disposable CI stack only.
sql(){ dc exec -T db psql -v ON_ERROR_STOP=1 -U bis -d "$1" -Atqc "$2"; }
[[ "$(sql bis "SELECT count(*) FROM sources WHERE state='published'")" == 0 ]]
[[ "$(sql bis "SELECT count(*) FROM product_index")" -gt 0 ]]
[[ "$(sql bis "SELECT has_table_privilege('bis_runtime','audit_events','DELETE')")" == f ]]
dc exec -T db pg_dump -U bis -d bis -Fc > "$work/db.dump"
dc exec -T db createdb -U bis rehearsal
dc exec -T db pg_restore --exit-on-error -U bis -d rehearsal < "$work/db.dump"
[[ "$(sql rehearsal "SELECT count(*) FROM product_index")" == "$(sql bis "SELECT count(*) FROM product_index")" ]]
[[ "$(sql rehearsal "SELECT count(*) FROM sources WHERE state='published'")" == 0 ]]
dc exec -T api node apps/api/dist/monitor.js --allow-staged
echo "Invited stack, staging, restricted access and isolated PostgreSQL restore passed"
