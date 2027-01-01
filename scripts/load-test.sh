#!/usr/bin/env bash
# Measures the disposable Docker platform with a synthetic volume, then reports latency, memory and slow queries.
# It fills the database: it refuses to run unless the caller states that the platform is disposable.
set -euo pipefail
if [ "${LOAD_TEST_DISPOSABLE:-}" != "yes" ]; then
  echo "Refus : ce script remplit la base. Relancer avec LOAD_TEST_DISPOSABLE=yes sur une plateforme jetable." >&2
  exit 1
fi
cd "$(dirname "$0")/.."
output="${1:-load-report}"
mkdir -p "$output"
database() { docker compose exec -T postgres psql --quiet --set ON_ERROR_STOP=1 --username "${POSTGRES_USER:-fodip}" --dbname "${POSTGRES_DB:-fodip}" "$@"; }

database < scripts/load-test-data.sql
# Bound values are never written to the log.
database --command "ALTER SYSTEM SET log_parameter_max_length = 0" --command "ALTER SYSTEM SET log_min_duration_statement = 500" --command "SELECT pg_reload_conf()" > /dev/null
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)

status=0
node scripts/load-test.mjs "$output/load.json" > "$output/load.md" 2> "$output/errors.txt" &
load=$!
while kill -0 "$load" 2> /dev/null; do docker stats --no-stream --format '{{.Name}};{{.CPUPerc}};{{.MemUsage}}' >> "$output/containers.csv" || true; done
wait "$load" || status=$?

slow=$(docker compose logs --no-color --since "$since" postgres | grep -c 'duration: ' || true)
{
  echo
  echo "Requêtes PostgreSQL de plus de 500 ms : $slow"
  echo
  echo "| Conteneur | CPU max % | Mémoire max |"
  echo "|---|---:|---:|"
  python3 - "$output/containers.csv" <<'PY'
import re, sys
peak = {}
units = {"B": 1 / 1048576, "KiB": 1 / 1024, "MiB": 1, "GiB": 1024}
for line in open(sys.argv[1], encoding="utf-8"):
    name, cpu, memory = line.strip().split(";")
    amount, unit = re.match(r"([\d.]+)(\w+)", memory).groups()
    before = peak.get(name, (0, 0))
    peak[name] = (max(before[0], float(cpu.rstrip("%"))), max(before[1], float(amount) * units[unit]))
for name, (cpu, memory) in sorted(peak.items()):
    print(f"| {name} | {cpu:.0f} | {memory:.0f} Mio |")
PY
} >> "$output/load.md"
cat "$output/load.md" "$output/errors.txt"
exit "$status"
