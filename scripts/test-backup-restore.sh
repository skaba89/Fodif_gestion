#!/usr/bin/env bash
# Proves that a backup restores everything, on a copy of a disposable platform (docs/63): same rows, same exact
# amounts, same structure, same files, and an API that works on the copy. Also proves that this test can fail:
# an altered value and a damaged archive must both be detected.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/resilience-lib.sh

echo "1/6 Sauvegarde de la base et des fichiers"
start=$(now_ms)
make_backup
backup_ms=$(($(now_ms) - start))

echo "2/6 Restauration dans une copie jetable"
start=$(now_ms)
restore_backup
restore_ms=$(($(now_ms) - start))

echo "3/6 Comparaison du contenu"
fingerprint "$scratch_db" > "$work/restored"
diff <(cut -d'|' -f1-2 "$work/original") <(cut -d'|' -f1-2 "$work/restored") || fail "objets en plus ou en moins dans la copie"
diff "$work/original" "$work/restored" || fail "la copie restaurée diffère de l'original"
cut -d'|' -f1 "$work/restored" | sort | uniq -c | awk '{ printf "  %s : %s identique(s)\n", $2, $1 }'
storage "$scratch_db" "$scratch_bucket" check

echo "4/6 Le contrôle détecte les altérations"
# $1: what changes. $2: the change, rolled back. $3: the objects that must differ, and no other.
must_differ() {
  fingerprint "$scratch_db" "$2" > "$work/altered"
  local found; found=$(diff "$work/restored" "$work/altered" | grep '^[<>]' | cut -c3- | cut -d'|' -f1-2 | sort -u | paste -sd' ' || true)
  [ "$found" = "$3" ] || fail "$1 : attendu « $3 », obtenu « $found »"
  echo "  détecté : $1"
}
must_differ "un centime sur une échéance" \
  "UPDATE echeances SET capital_du = capital_du + 0.01 WHERE id = (SELECT min(id::text)::uuid FROM echeances);" \
  "sum|public.echeances.capital_du table|public.echeances"
must_differ "une microseconde sur une date" \
  "UPDATE utilisateurs SET created_at = created_at + interval '1 microsecond' WHERE email = 'pme@fodip.local';" \
  "table|public.utilisateurs"
must_differ "un déclencheur d'immutabilité désactivé" \
  "ALTER TABLE visite_photos DISABLE TRIGGER trg_prevent_field_photo_mutation;" \
  "trigger|public.visite_photos.trg_prevent_field_photo_mutation"
must_differ "une valeur de plus dans une règle" \
  "ALTER TABLE decaissements DROP CONSTRAINT ck_decaissements_statut, ADD CONSTRAINT ck_decaissements_statut CHECK (statut IN ('PREVU', 'EFFECTUE', 'ANNULE', 'AUTRE'));" \
  "constraint|public.decaissements.ck_decaissements_statut"
must_differ "un index supprimé" "DROP INDEX idx_visite_photos_visite;" "index|public.idx_visite_photos_visite"

# $1: what changes. $2: the change, kept until the restore of step 5. $3: the expected count.
must_report() {
  pg "$scratch_db" --command "$2"
  storage "$scratch_db" "$scratch_bucket" check > "$work/references" && fail "$1 : non détecté"
  grep -q "$3" "$work/references" || fail "$1 : rapport inattendu"
  echo "  détecté : $1"
}
must_report "une pièce différente de son empreinte" \
  "UPDATE dossier_documents SET checksum_sha256 = repeat('0', 64) WHERE id = (SELECT min(id::text)::uuid FROM dossier_documents)" "altérés : 1"
must_report "une référence sans fichier et un fichier orphelin" \
  "UPDATE dossier_documents SET storage_key = storage_key || '.perdu' WHERE id = (SELECT min(id::text)::uuid FROM dossier_documents)" \
  "manquants : 1, altérés : 0, orphelins : 1"

echo "5/6 Une archive endommagée est refusée, sans toucher à la cible"
# $1: description, $2: archive. Without its checksum file, pg_restore itself must fail and change nothing.
must_refuse() {
  fingerprint "$scratch_db" > "$work/target"
  if bash scripts/restore-postgres.sh "$2" --target-db "$scratch_db" > /dev/null 2>&1; then fail "$1 : archive acceptée"; fi
  fingerprint "$scratch_db" | cmp --silent - "$work/target" || fail "$1 : la cible a été modifiée"
  echo "  refusé : $1"
}
size=$(stat --format %s "$dump")
head -c $((size * 2 / 3)) "$dump" > "$work/truncated.dump"
must_refuse "archive tronquée, sans empreinte" "$work/truncated.dump"
cp "$dump" "$work/flipped.dump"
printf '\xff\x00\xff\x00' | dd of="$work/flipped.dump" bs=1 seek=$((size - 200)) conv=notrunc status=none
cp "$dump.sha256" "$work/flipped.dump.sha256"
must_refuse "quatre octets modifiés, avec empreinte" "$work/flipped.dump"
object="$(find "$work/objects" -type f ! -name manifest.json -print -quit)"
[ -n "$object" ] || fail "aucun fichier dans la sauvegarde : lancer scripts/docker-smoke.sh avant"
printf 'x' >> "$object"
storage "$scratch_db" "$scratch_bucket" restore /work/objects > "$work/refusal" 2>&1 && fail "fichier endommagé accepté"
grep -q 'Damaged file' "$work/refusal" || fail "refus pour une autre raison que l'endommagement"
echo "  refusé : fichier endommagé dans la sauvegarde"

# The real recovery path: the target already holds data, here the altered references of step 4.
bash scripts/restore-postgres.sh "$dump" --target-db "$scratch_db" > /dev/null
fingerprint "$scratch_db" | cmp --silent - "$work/restored" || fail "restauration par-dessus une base existante infidèle"
echo "  restauration fidèle par-dessus une base modifiée"

echo "6/6 L'application redémarre sur la copie"
start=$(now_ms)
start_api restored
api_ms=$(($(now_ms) - start))
check read

echo "Sauvegarde vérifiée. Mesures : sauvegarde ${backup_ms} ms, restauration ${restore_ms} ms, démarrage de l'API ${api_ms} ms."
