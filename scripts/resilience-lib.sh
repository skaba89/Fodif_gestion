# shellcheck shell=bash
# Shared by the backup, rollback and outage tests. Source it from the repository root.
# The tests write only to a copy: one scratch database and one scratch bucket, both removed at the end.
if [ "${RESILIENCE_TEST_DISPOSABLE:-}" != "yes" ]; then
  echo "Refus : ce test crée, modifie et supprime des copies, et peut arrêter des services." >&2
  echo "Relancer avec RESILIENCE_TEST_DISPOSABLE=yes sur une plateforme jetable." >&2
  exit 1
fi

compose_file="${COMPOSE_FILE:-docker-compose.yml}"
live_db="${POSTGRES_DB:-fodip}"
database_url_prefix="postgresql://${POSTGRES_USER:-fodip}:${POSTGRES_PASSWORD:-fodip_local_dev}@postgres:5432"
live_bucket="fodip-documents"
scratch_db="fodip_restore_test"
scratch_bucket="fodip-restore-test"
work="$(mktemp -d)"
api=""

fail() { echo "ÉCHEC : $*" >&2; exit 1; }
now_ms() { date +%s%3N; }

pg() {
  local db="$1"; shift
  docker compose exec -T postgres psql --quiet --no-psqlrc --tuples-only --no-align --set ON_ERROR_STOP=1 \
    --username "${POSTGRES_USER:-fodip}" --dbname "$db" "$@"
}

# $2: optional SQL run first, in the same transaction, which is always rolled back.
fingerprint() {
  { echo 'BEGIN ISOLATION LEVEL REPEATABLE READ;'; echo "${2:-}"; cat scripts/database-fingerprint.sql; echo 'ROLLBACK;'; } | pg "$1"
}

# Object storage commands run in the API image: it holds the S3 client, and the MinIO image has no shell.
storage() {
  local db="$1" bucket="$2"; shift 2
  DATABASE_URL="$database_url_prefix/$db" STORAGE_BUCKET="$bucket" docker compose --progress quiet run --rm --no-deps -T \
    --user "$(id -u):$(id -g)" --env DATABASE_URL --env STORAGE_BUCKET --volume "$work:/work" api \
    node scripts/object-storage.js "$@"
}

# An API on the copy, without a restart policy: if it stops, the test sees it.
start_api() {
  # Recent sign-in attempts on the original would count against the accounts used here (five a minute).
  pg "$scratch_db" --command "TRUNCATE rate_limit_hits, rate_limit_blocks"
  api="${COMPOSE_PROJECT_NAME:-fodip}-resilience-$$-$1"
  DATABASE_URL="$database_url_prefix/$scratch_db" STORAGE_BUCKET="$scratch_bucket" docker compose --progress quiet run --detach --no-deps \
    --name "$api" --env DATABASE_URL --env STORAGE_BUCKET api > /dev/null
  check ready up up 60
}
stop_api() { [ -z "$api" ] || docker rm --force "$api" > /dev/null 2>&1 || true; api=""; }
check() { docker exec --interactive "$api" node --input-type=module - "$@" < scripts/business-check.mjs; }

drop_copy() {
  pg postgres --command "SET client_min_messages = warning" --command "DROP DATABASE IF EXISTS $scratch_db WITH (FORCE)"
  storage postgres "$scratch_bucket" drop-scratch > /dev/null
}

# The fingerprint and the dump read the same snapshot: the platform may keep writing (its own health check
# does, through the rate limiter) without making the comparison fail or hiding a difference.
# Database first, files second: a file added in between is a harmless extra, a missing file would be a loss.
make_backup() {
  mkfifo "$work/session"
  pg "$live_db" < "$work/session" > "$work/original.raw" &
  local session=$!
  exec 3> "$work/session"
  echo 'BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT pg_export_snapshot();' >&3
  until [ -s "$work/original.raw" ]; do kill -0 "$session" || fail "session PostgreSQL perdue"; sleep 0.1; done
  BACKUP_SNAPSHOT="$(head -n 1 "$work/original.raw")" bash scripts/backup-postgres.sh "$work" > /dev/null
  { cat scripts/database-fingerprint.sql; echo 'ROLLBACK;'; } >&3
  exec 3>&-
  wait "$session"
  tail -n +2 "$work/original.raw" > "$work/original"
  dump="$(find "$work" -name '*.dump' -print -quit)"
  storage "$live_db" "$live_bucket" backup /work/objects
}
restore_backup() {
  drop_copy
  pg postgres --command "CREATE DATABASE $scratch_db"
  bash scripts/restore-postgres.sh "$dump" --target-db "$scratch_db" > /dev/null
  storage "$scratch_db" "$scratch_bucket" restore /work/objects
}

cleanup() {
  local status=$?
  if [ "$status" -ne 0 ] && [ -n "$api" ]; then docker logs --tail 40 "$api" >&2 || true; fi
  stop_api
  export COMPOSE_FILE="$compose_file"
  # After an interrupted outage test, the platform must be left running.
  docker compose up --detach --no-deps --no-recreate --wait postgres minio > /dev/null 2>&1 || true
  drop_copy || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
