#!/usr/bin/env bash
# Cuts PostgreSQL, then the object storage, of a disposable platform (docs/63). The API must say so in its
# readiness, keep running, recover without a restart, and never record twice what a user sends again.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/resilience-lib.sh

count() { pg "$scratch_db" --command "SELECT count(*) FROM $1"; }
# The API on the copy has no restart policy: still running since the same instant means it never stopped.
same_process() { [ "$(docker inspect --format '{{.State.Running}} {{.State.StartedAt}}' "$api")" = "$process" ] || fail "l'API s'est arrêtée : $1"; }
refused() { [[ "$1" =~ ^5[0-9][0-9]$ ]] || fail "$2 : réponse « $1 » au lieu d'une erreur 5xx"; }

echo "1/4 Copie de la plateforme et API"
make_backup
restore_backup
start_api outage
process=$(docker inspect --format '{{.State.Running}} {{.State.StartedAt}}' "$api")
tokens=$(check tokens)
pme=$(python3 -c 'import json, sys; print(json.loads(sys.argv[1])["pme"])' "$tokens")
direction=$(python3 -c 'import json, sys; print(json.loads(sys.argv[1])["direction"])' "$tokens")
IFS='|' read -r financing installment < <(pg "$scratch_db" --command \
  "SELECT e.financement_id, e.id FROM echeances e LEFT JOIN remboursements r ON r.echeance_id = e.id
   GROUP BY e.id HAVING e.montant_total_du - coalesce(sum(r.montant_paye), 0) > 10 ORDER BY e.id LIMIT 1")
repay() { check repayStatus "$direction" "$financing" "$installment" "$1"; }

echo "2/4 Perte de PostgreSQL"
repayments=$(count remboursements)
docker compose stop postgres > /dev/null 2>&1
check ready down up 30
refused "$(repay coupure-1)" "remboursement sans base"
docker compose start postgres > /dev/null 2>&1
check ready up up 60
same_process "perte de PostgreSQL"
[ "$(repay coupure-1)" = 201 ] || fail "le même envoi est refusé après la reprise"
[ "$(repay coupure-1)" = 201 ] || fail "l'envoi répété n'obtient pas la réponse enregistrée"
[ "$(count remboursements)" = $((repayments + 1)) ] || fail "remboursement absent ou enregistré deux fois"
echo "  même envoi répété deux fois : un seul remboursement"

echo "3/4 Arrêt brutal de PostgreSQL pendant un remboursement"
# The lock holds the repayment in the middle of its transaction until the server is killed.
pg "$scratch_db" --command "BEGIN; SELECT 1 FROM echeances WHERE id = '$installment' FOR UPDATE; SELECT pg_sleep(60)" > /dev/null 2>&1 &
sleep 1
repay coupure-2 > "$work/interrupted" &
request=$!
waiting="SELECT count(*) FROM pg_stat_activity WHERE datname = '$scratch_db' AND wait_event_type = 'Lock'"
for attempt in $(seq 1 50); do [ "$(pg postgres --command "$waiting")" = 0 ] || break; sleep 0.2; done
[ "$attempt" -lt 50 ] || fail "le remboursement n'a pas été interrompu en cours de route"
docker compose kill postgres > /dev/null 2>&1
wait "$request"
refused "$(cat "$work/interrupted")" "remboursement interrompu"
docker compose start postgres > /dev/null 2>&1
check ready up up 60
same_process "arrêt brutal de PostgreSQL"
[ "$(count remboursements)" = $((repayments + 1)) ] || fail "un remboursement interrompu a laissé une trace"
# Known limit (docs/63): the key stays reserved, so the same request answers 409 until it is sent as a new one.
# That is safe, never a double payment. Once fixed, the first branch applies.
case "$(repay coupure-2)" in
  201) echo "  rien d'enregistré à moitié ; le même envoi aboutit après la reprise" ;;
  409) [ "$(repay coupure-2-bis)" = 201 ] || fail "un nouvel envoi est refusé après la reprise"
       echo "  rien d'enregistré à moitié ; même envoi bloqué (409, limite connue), nouvel envoi accepté" ;;
  *) fail "réponse inattendue au même envoi après la reprise" ;;
esac
[ "$(count remboursements)" = $((repayments + 2)) ] || fail "remboursement absent ou enregistré deux fois"

echo "4/4 Perte du stockage des fichiers"
documents=$(count dossier_documents)
docker compose stop minio > /dev/null 2>&1
check ready up down 30
refused "$(check uploadStatus "$pme" "apres la coupure")" "dépôt sans stockage"
[ "$(count dossier_documents)" = "$documents" ] || fail "une pièce sans fichier a été enregistrée"
docker compose start minio > /dev/null 2>&1
check ready up up 60
same_process "perte du stockage"
[ "$(check uploadStatus "$pme" "apres la coupure")" = 201 ] || fail "le dépôt est refusé après la reprise"
[ "$(count dossier_documents)" = $((documents + 1)) ] || fail "pièce absente ou enregistrée deux fois"
check read
storage "$scratch_db" "$scratch_bucket" check
echo "Pannes et reprises vérifiées, sans redémarrage de l'API."
