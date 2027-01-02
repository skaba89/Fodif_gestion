# Runbook : sauvegarde, restauration et retour arrière

Date : 2027-01-01. Complète `docs/16-SAUVEGARDES-RESTAURATION.md`. Essais sur plateforme jetable et données fictives
seulement. Aucune procédure n'a été exercée sur un environnement hébergé.

## Prérequis

- La pile Docker Compose tourne, et l'image de l'API est celle de la version en service.
- Les clés `PII_ENCRYPTION_KEY` et `MFA_SECRET_ENCRYPTION_KEY` sont conservées **à part**. Sans elles, les téléphones
  et les secrets MFA restaurés sont illisibles (`docs/40`). Les scripts ne les sauvegardent pas et ne les affichent pas.
- L'archive et les fichiers contiennent des données personnelles **en clair** : stockage chiffré et accès restreint.
- Place libre : deux fois la taille de la base et des fichiers.

## Sauvegarder

Toujours la base d'abord, les fichiers ensuite : un fichier en trop est sans gravité, un fichier absent est une perte.

```bash
dossier="$PWD/backups/$(date -u +%Y%m%dT%H%M%SZ)"; mkdir -p "$dossier"
bash scripts/backup-postgres.sh "$dossier"
docker compose run --rm --no-deps -T --user "$(id -u):$(id -g)" --volume "$dossier:/backup" \
  api node scripts/object-storage.js backup /backup/objets
```

Contrôle : un fichier `.dump`, son `.dump.sha256`, et `objets/manifest.json`. Une sauvegarde interrompue n'a pas ces
noms définitifs et ne peut pas être restaurée.

## Restaurer

Restaurer **à côté**, vérifier, puis basculer. L'ancienne base reste disponible sous un autre nom.

```bash
docker compose stop api web
docker compose exec -T postgres createdb --username fodip fodip_reprise
bash scripts/restore-postgres.sh "$dossier"/fodip-*.dump --target-db fodip_reprise
docker compose exec -T postgres psql --username fodip --dbname postgres \
  --command "ALTER DATABASE fodip RENAME TO fodip_avant_reprise" \
  --command "ALTER DATABASE fodip_reprise RENAME TO fodip"
```

Si des fichiers sont perdus, les restaurer dans un bucket vide, puis le contrôler :

```bash
docker compose run --rm --no-deps -T --env STORAGE_BUCKET=fodip-documents-reprise --volume "$dossier:/backup:ro" \
  api node scripts/object-storage.js restore /backup/objets
docker compose run --rm --no-deps -T --env STORAGE_BUCKET=fodip-documents-reprise api node scripts/object-storage.js check
```

Faire pointer `STORAGE_BUCKET` de l'API vers ce bucket, puis `docker compose start api web`.

Contrôles avant de rouvrir l'accès : `/api/v1/health/ready` répond 200 ; `object-storage.js check` annonce
0 manquant et 0 altéré ; une connexion, un dossier et une pièce s'ouvrent.

## Revenir à la version précédente

1. Noter l'empreinte de l'image en service et de la précédente. Sauvegarder.
2. Redéployer l'image précédente **sans toucher à la base**. On n'annule jamais une migration.
3. Faire les contrôles ci-dessus.
4. Pour revenir à la version récente : redéployer son image, puis les mêmes contrôles.

Le lanceur de migrations de l'ancienne version passe celles qu'il connaît et ignore les autres : constaté avec
45 migrations connues sur 47 appliquées. Il refuserait une migration déjà appliquée puis modifiée.

Cela ne vaut que pour des migrations additives. Avant chaque mise en service, lancer `scripts/test-rollback.sh` avec
`PREVIOUS_REF` égal à la version **réellement** en service.

## Conditions d'arrêt

Arrêter et prévenir le responsable d'exploitation si :

- `restore-postgres.sh` refuse l'archive (empreinte) ou échoue : la cible est alors inchangée, prendre une autre sauvegarde ;
- `check` annonce un fichier manquant ou altéré ;
- l'archive est plus ancienne que le schéma en place : la restauration par-dessus est refusée, restaurer à côté ;
- l'ancienne version rejoue une migration, ou `/health/ready` ne revient pas à 200 ;
- les clés de chiffrement sont introuvables.

## Essais répétables

Ils travaillent sur une copie (base `fodip_restore_test`, bucket `fodip-restore-test`), supprimée à la fin. Ils
refusent de partir sans `RESILIENCE_TEST_DISPOSABLE=yes`. Il faut au moins une pièce : lancer `docker-smoke.sh` avant.

| Essai | Ce qu'il prouve |
|---|---|
| `scripts/test-backup-restore.sh` | Lignes, sommes exactes, structure et fichiers identiques ; API en service sur la copie. Échoue si une valeur, une règle, un index, un déclencheur ou un fichier change, ou si l'archive est endommagée |
| `scripts/test-rollback.sh` | Ancienne version sur le schéma à jour : lectures et un dépôt de pièce, puis retour. Aucune ligne perdue ni modifiée |
| `scripts/test-outage.sh` | Perte de PostgreSQL (arrêt, puis arrêt brutal pendant un remboursement) et du stockage : `/health/ready` passe à 503 puis 200, l'API ne redémarre pas, rien n'est enregistré deux fois |

La sortie ne contient que des noms de tables, des empreintes, des nombres et des identifiants de stockage.

## Durées mesurées

Poste de développement partagé (4 cœurs), 2027-01-01. Ce ne sont **pas** des objectifs : RPO et RTO restent à fixer
par l'institution (DEC-003).

| Mesure | Données de démonstration | Base de 26 Mo (5 000 dossiers, 18 000 échéances) |
|---|---:|---:|
| Sauvegarde, base et fichiers | 3,3 s | 3,0 s |
| Restauration dans une copie, contrôle des fichiers compris | 6,3 s | 4,1 s |
| Démarrage de l'API sur la copie | 4,3 s | 3,0 s |
| Procédure « Restaurer » complète, arrêt de l'API compris | non mesurée | 8,4 s |

- Un seul fichier de 31 octets dans les deux cas : la durée pour un vrai volume de pièces **n'est pas mesurée**.
- RPO : tout ce qui est écrit après la dernière sauvegarde est perdu. Sans planification, il n'est pas borné.
- Les 8,4 s ne comptent ni la détection, ni la décision, ni le transfert d'une sauvegarde hors site.

## Limites connues

- **Stockage** : ces durées et ces essais ont été obtenus ici avec un serveur S3 de substitution (`s3rver`), l'image MinIO
  n'étant pas accessible. La preuve sur MinIO est celle du job `docker` de la CI.
- **Remboursement coupé en cours de route** : si la base tombe pendant l'enregistrement, rien n'est écrit, mais la clé
  d'idempotence reste réservée et le même envoi répond 409. Vérifier que le remboursement est absent, puis le saisir
  à nouveau (nouvelle clé). C'est voulu : avant le 2027-01-01, une panne juste après l'écriture libérait la clé, et un
  renvoi pouvait enregistrer deux fois le même paiement.
- **Plateforme neuve** : `/health/ready` répond 503 tant que le bucket n'existe pas, et l'API ne le crée qu'au premier
  dépôt. Créer le bucket avant la mise en service.
- **Dépendance figée** (qui ne répond plus sans couper la connexion) : `/health/ready` ne répond pas au lieu de 503, et
  `/health/live` met 5 s, car le limiteur de débit interroge la base. C'est le délai maximal de la sonde Kubernetes :
  les pods pourraient redémarrer.
- **Comparaison** : pour les règles, index et vues, un changement limité aux parenthèses ou aux conversions de texte n'est
  pas vu, car PostgreSQL les réécrit lui-même à la restauration. Propriétaires et droits SQL ne sont pas sauvegardés.
- Ni planification, ni copie hors site, ni chiffrement des archives, ni restauration à un instant précis.
