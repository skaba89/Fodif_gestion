#!/usr/bin/env bash
# Puts the previous version of the API back on the migrated schema, lets it read and write, then returns to the
# current version, on a copy of a disposable platform (docs/63). Nothing may be lost in either direction.
# PREVIOUS_REF: commit to go back to. By default, the last state of main before migrations 046 and 047.
# PREVIOUS_IMAGE: an API image already built, instead of building PREVIOUS_REF.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/resilience-lib.sh
previous_ref="${PREVIOUS_REF:-b213c523b866f7db4736fe6944f32d33c23cd0f4}"

# Every row as "table|hash". Two exceptions: the rate limiter counts every request, and a sign-in dates the account.
rows() {
  pg "$scratch_db" <<'SQL' | sort
SET TimeZone = 'UTC';
SELECT format('SELECT %L, encode(sha256(convert_to(%s, ''UTF8'')), ''hex'') FROM %I t', tablename,
  CASE tablename WHEN 'utilisateurs' THEN '(to_jsonb(t) - ''last_login_at'' - ''updated_at'')::text' ELSE 't::text' END, tablename)
FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE 'rate\_limit\_%' \gexec
SQL
}
structure() { fingerprint "$scratch_db" | grep -vE '^(table|sum)\|'; }

echo "1/5 Image de la version précédente"
start=$(now_ms)
if [ -z "${PREVIOUS_IMAGE:-}" ]; then
  git cat-file -e "$previous_ref^{commit}" 2> /dev/null || git fetch --quiet --depth 1 origin "$previous_ref"
  mkdir "$work/source"
  git archive "$previous_ref" | tar --extract --directory "$work/source"
  PREVIOUS_IMAGE="${COMPOSE_PROJECT_NAME:-fodip}-api-previous"
  docker build --quiet --file "$work/source/apps/api/Dockerfile" --tag "$PREVIOUS_IMAGE" "$work/source" > /dev/null
fi
echo "  prête en $(($(now_ms) - start)) ms"
printf 'services:\n  api:\n    image: %s\n' "$PREVIOUS_IMAGE" > "$work/previous.yml"

echo "2/5 Copie de la plateforme, schéma à jour"
make_backup
restore_backup
rows > "$work/rows.before"
structure > "$work/structure.before"

echo "3/5 Retour à la version précédente"
export COMPOSE_FILE="$compose_file:$work/previous.yml"
start=$(now_ms)
# An operator may well run the old migration job: it must skip what it knows and leave the rest alone.
DATABASE_URL="$database_url_prefix/$scratch_db" docker compose --progress quiet run --rm --no-deps -T --env DATABASE_URL api \
  node scripts/run-migrations.js > "$work/migrations"
if grep -q '^Applying' "$work/migrations"; then fail "l'ancienne version a rejoué une migration"; fi
echo "  migrations : $(grep -c '^Skipping' "$work/migrations") connues de l'ancienne version, $(pg "$scratch_db" --command 'SELECT count(*) FROM schema_migrations WHERE success') dans la base"
start_api previous
echo "  ancienne version en service après $(($(now_ms) - start)) ms"
check read
check write "ecrit par la version precedente"
stop_api

echo "4/5 Retour à la version actuelle"
export COMPOSE_FILE="$compose_file"
start=$(now_ms)
DATABASE_URL="$database_url_prefix/$scratch_db" docker compose --progress quiet run --rm --no-deps -T --env DATABASE_URL api \
  node scripts/run-migrations.js > "$work/migrations"
if grep -q '^Applying' "$work/migrations"; then fail "une migration a été rejouée"; fi
start_api current
echo "  version actuelle en service après $(($(now_ms) - start)) ms"
check read

echo "5/5 Rien n'est perdu"
rows > "$work/rows.after"
structure | cmp --silent - "$work/structure.before" || fail "la structure de la base a changé"
lost=$(comm -23 "$work/rows.before" "$work/rows.after" | cut -d'|' -f1 | sort | uniq -c)
[ -z "$lost" ] || fail "lignes perdues ou modifiées : $lost"
added=$(comm -13 "$work/rows.before" "$work/rows.after" | cut -d'|' -f1 | sort | uniq -c | awk '{ print $2 "=" $1 }')
[ "$(grep -v '^audit_logs=' <<< "$added")" = "dossier_documents=1" ] || fail "écritures inattendues : $added"
echo "  $(wc -l < "$work/rows.before") ligne(s) d'origine intactes ; ajouts : $(paste -sd' ' <<< "$added")"
storage "$scratch_db" "$scratch_bucket" check
echo "Retour arrière vérifié, dans les deux sens."
