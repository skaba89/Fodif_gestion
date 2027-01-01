#!/usr/bin/env bash
# Qualification of the DSIG AI Gateway in the REC environment, with synthetic documents only.
# Same request and same outcomes as apps/api/src/ai-gateway/dsig-ai.provider.ts, without its single
# retry on 429: every refusal must show in the report. See docs/45-CONNECTEUR-IA-DSIG.md.
#
#   AI_GATEWAY_ENV=REC AI_GATEWAY_URL=https://... AI_GATEWAY_KEY=... bash scripts/qualify-ai-gateway.sh [folder]
#
# Optional: AI_GATEWAY_CONFIG (label in the report), AI_GATEWAY_TIMEOUT_MS (60000).
# Exit code: 0 every case exact, 1 at least one failure or wrong value, 2 refused to start.
set +x
set -euo pipefail

refuse() { echo "REFUS : $1" >&2; exit 2; }

[ "${AI_GATEWAY_ENV:-}" = REC ] || refuse "AI_GATEWAY_ENV doit valoir REC"
for tool in curl jq sha256sum; do command -v "$tool" >/dev/null || refuse "$tool est nécessaire"; done
url="${AI_GATEWAY_URL:-}"
key="${AI_GATEWAY_KEY:-}"
# Kept as a shell variable only: curl and jq must not inherit the key.
export -n AI_GATEWAY_KEY
[ -n "$url" ] && [ -n "$key" ] || refuse "AI_GATEWAY_URL et AI_GATEWAY_KEY sont obligatoires"
[ "${#key}" -ge 32 ] || refuse "AI_GATEWAY_KEY doit contenir au moins 32 caractères"
# Quotes, backslashes, spaces or line breaks would change the header given to curl.
[[ "$key" =~ ^[][A-Za-z0-9._~+/=:@!#$%*,\;{}()|-]+$ ]] || refuse "AI_GATEWAY_KEY contient un caractère inattendu"
private='(localhost|\[::1\]|(127|10)(\.[0-9]{1,3}){3}|192\.168(\.[0-9]{1,3}){2}|172\.(1[6-9]|2[0-9]|3[01])(\.[0-9]{1,3}){2})'
[[ "$url" =~ ^https://[^/?#@[:space:]]+(/[^?#@[:space:]]*)?$ || "$url" =~ ^http://$private(:[0-9]+)?(/[^?#@[:space:]]*)?$ ]] \
  || refuse "AI_GATEWAY_URL : HTTPS, ou HTTP vers une adresse privée, sans identifiant ni paramètre"
while [[ "$url" == */ ]]; do url="${url%/}"; done
timeout_ms="${AI_GATEWAY_TIMEOUT_MS:-60000}"
[[ "$timeout_ms" =~ ^[1-9][0-9]{0,5}$ ]] || refuse "AI_GATEWAY_TIMEOUT_MS doit être un entier positif"
label="$(printf '%s' "${AI_GATEWAY_CONFIG:-defaut}" | tr -cd 'A-Za-z0-9._:/-' | cut -c1-60)"

cases="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/qualify-ai-gateway.json"
out="${1:-tmp/ai-gateway-qualification}"
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
: > "$work/results"

count="$(jq '.cases | length' "$cases")"
for ((index = 0; index < count; index++)); do
  jq -c --argjson index "$index" '{schema_id, schema_version, json_schema, instructions,
    messages: [{role: "user", content: .cases[$index].content}], max_tokens}' "$cases" > "$work/request"
  id="$(cat /proc/sys/kernel/random/uuid 2>/dev/null || uuidgen)"
  : > "$work/answer"
  code=0
  # The key goes through standard input: it never appears in the list of processes.
  measure="$(printf 'header = "Authorization: Bearer %s"\n' "$key" | curl --disable --config - --silent --noproxy '*' \
    --proto '=http,https' --max-time "$(jq -n "$timeout_ms / 1000")" --max-filesize 262144 --output "$work/answer" \
    --header 'Content-Type: application/json' --header "X-Request-ID: $id" --data-binary "@$work/request" \
    --write-out '%{http_code} %{time_total}' "$url/v1/structured")" || code=$?
  read -r status seconds <<< "${measure:-000 0}"
  [ "$(wc -c < "$work/answer")" -le 262144 ] || code=63
  # Neither the answer nor the error message of the gateway is copied: only the outcome and the comparison.
  jq -c -n --rawfile answer "$work/answer" --slurpfile spec "$cases" --argjson index "$index" \
    --argjson code "$code" --argjson status "$((10#$status))" --argjson ms "$(jq -n "$seconds * 1000 | round")" --arg id "$id" '
    ($spec[0]) as $spec | $spec.cases[$index] as $case
    | (try ($answer | fromjson) catch null) as $raw | (if ($raw | type) == "object" then $raw else {} end) as $body
    | (if ($body.error | type) == "object" then $body.error.code else null end) as $error
    | (if $code == 28 then "TIMEOUT" elif $code == 63 then "INVALID_OUTPUT" elif $code != 0 then "NETWORK"
       elif $status >= 300 and $status < 400 then "NETWORK"
       elif $status == 429 then (if $error == "quota_exceeded" then "QUOTA_EXCEEDED" else "RATE_LIMITED" end)
       elif $status >= 500 then "UNAVAILABLE"
       elif $status >= 400 then (if $error == "output_invalid" or $error == "output_truncated" then "INVALID_OUTPUT" else "REFUSED" end)
       elif ($body.data | type) != "object" or ($body.model | type) != "string"
         or $body.schema_id != $spec.schema_id or $body.schema_version != $spec.schema_version then "INVALID_OUTPUT"
       else "OK" end) as $outcome
    | {cas: $case.id, issue: $outcome, http: $status, ms: $ms, correlation: $id,
       modele: (if $outcome == "OK" then ($body.model | gsub("[^A-Za-z0-9._:/-]"; "")[0:80]) else null end)}
      + (if $outcome != "OK" then {justes: 0, faux: 0, abstentions: 0} else
          [$case.expected | to_entries[] | {expected: .value, actual: $body.data[.key]}]
          | {justes: map(select(.actual == .expected)) | length,
             faux: map(select(.actual != .expected and .actual != null)) | length,
             abstentions: map(select(.actual != .expected and .actual == null)) | length} end)' >> "$work/results"
  tail -n 1 "$work/results" | jq -r '"\(.cas) : \(.issue) (\(.ms) ms)"'
done

jq -s --arg label "$label" --arg date "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --slurpfile spec "$cases" \
  --arg schema "$(jq -cj .json_schema "$cases" | sha256sum | cut -d' ' -f1)" \
  --arg instructions "$(jq -j .instructions "$cases" | sha256sum | cut -d' ' -f1)" '
  def rank($part): sort | if length == 0 then null else .[((length * $part | ceil) - 1)] end;
  {date: $date, environnement: "REC", configuration: $label, schema_id: $spec[0].schema_id, schema_version: $spec[0].schema_version,
   schemaSha256: $schema, consignesSha256: $instructions,
   conforme: all(.[]; .issue == "OK" and .faux == 0 and .abstentions == 0),
   modeles: (group_by(.modele) | map({modele: (.[0].modele // "aucune réponse exploitable"), appels: length,
     reponses: map(select(.issue == "OK")) | length, justes: map(.justes) | add, faux: map(.faux) | add,
     abstentions: map(.abstentions) | add, p50Ms: map(.ms) | rank(0.5), p95Ms: map(.ms) | rank(0.95),
     echecs: (map(select(.issue != "OK").issue) | group_by(.) | map("\(.[0]) x\(length)") | join(", "))})), cas: .}' "$work/results" > "$out/rapport.json"

jq -r '"# Qualification de la passerelle IA (REC) - \(.date)", "",
  "Configuration `\(.configuration)`, schéma `\(.schema_id)` version \(.schema_version). Données synthétiques.", "",
  "- SHA-256 du schéma (JSON compact) : `\(.schemaSha256)`", "- SHA-256 des consignes (UTF-8) : `\(.consignesSha256)`",
  "- Résultat : \(if .conforme then "PASS" else "FAIL" end)", "",
  "| Modèle | Appels | Réponses | Champs justes | Champs faux | Abstentions à tort | p50 | p95 | Échecs |", "|---|---:|---:|---:|---:|---:|---:|---:|---|",
  (.modeles[] | "| \(.modele) | \(.appels) | \(.reponses) | \(.justes) | \(.faux) | \(.abstentions) | \(.p50Ms) ms | \(.p95Ms) ms | \(if .echecs == "" then "-" else .echecs end) |"), "",
  "| Cas | Issue | HTTP | Durée | Justes | Faux | Abstentions à tort | Corrélation |", "|---|---|---:|---:|---:|---:|---:|---|",
  (.cas[] | "| \(.cas) | \(.issue) | \(.http) | \(.ms) ms | \(.justes) | \(.faux) | \(.abstentions) | \(.correlation) |")' "$out/rapport.json" > "$out/rapport.md"
echo "Rapport : $out/rapport.md et $out/rapport.json"
jq -e .conforme "$out/rapport.json" >/dev/null
