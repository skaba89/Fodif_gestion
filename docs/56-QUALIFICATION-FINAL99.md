# Qualification FINAL99

Date : 2027-01-01. Mesures : CI 53131058396, commit `ef9fd126`, données fictives. Le commit final est celui de
la fusion de la PR #263 ; l'artefact `institutional-evidence` de sa CI en contient l'empreinte.

« Livré » veut dire codé et testé, pas validé par le FODIP. **FINAL99 reste une cible : aucune note n'est calculée.**

## Avis

| Usage | Avis | Raison |
|---|---|---|
| Démonstration isolée, données fictives | **GO technique** si la CI du commit présenté est verte | 8 vulnérabilités acceptées jusqu'au 2027-03-31, accord du propriétaire ; usage du logo à faire accepter (DEC-008) |
| Pilote avec données réelles | **NO-GO** | Portes G1 à G8 et décisions DEC-001 à DEC-013 ouvertes |
| Production nationale | **NO-GO** | G9 non autorisée |

## Contrôles

| Contrôle | État | Preuve |
|---|---|---|
| Tests unitaires de l'API | PASS | 436 réussis |
| Intégration PostgreSQL et MinIO | PASS | 224 réussis |
| Parcours navigateur, ordinateur et mobile simulé | PASS | 179 réussis, 24 ignorés selon la configuration des navigateurs |
| CodeQL, dépendances, licences, secrets, images | PASS avec réserve | 8 exceptions datées dans `.trivyignore` |
| Sauvegarde puis restauration | PASS | mêmes nombres de lignes dans chaque table ; le contenu n'est pas comparé |
| SBOM signés | PASS | artefact `sboms` |
| Charge en lecture | Mesurée, sans verdict | tableau ci-dessous ; seuil à fixer (DEC-013) |
| Charge en écriture, montée à plusieurs centaines d'utilisateurs | NOT RUN | — |
| Retour à la version précédente de l'application | NOT RUN | migrations additives, mais échange d'images jamais exécuté |
| Test d'intrusion externe | BLOCKED | prestataire et périmètre à choisir (DEC-007) |
| KMS, hébergement, sauvegarde hors site, RPO et RTO | BLOCKED | DEC-001 à DEC-003 |
| Lecteur d'écran et téléphone réels | NOT RUN | — |
| Recette métier signée | BLOCKED | modèle prêt dans `docs/templates/` |

## Charge mesurée

5 000 dossiers, 1 500 financements, 18 000 échéances, 1 600 lectures, 20 en même temps, aucune erreur. Tout tourne sur
une seule machine de CI, l'outil de mesure compris : ces durées ne prédisent pas celles d'un hébergement.

| Écran | Un utilisateur, p95 | 20 en même temps, p95 |
|---|---:|---:|
| Cockpit Direction | 0,20 s | 2,0 s |
| Indicateurs par région | 0,40 s | 2,4 s |
| Détail d'un indicateur | 0,05 s | 1,2 s |
| Risques | 0,08 s | 1,4 s |
| Financements | 0,05 s | 1,3 s |
| File de l'agent | 0,02 s | 1,2 s |
| Synthèse de l'agent | 0,01 s | 1,2 s |
| Notifications | 0,01 s | 1,4 s |

PostgreSQL sature presque quatre cœurs pendant l'essai ; c'est la limite actuelle. Mémoire maximale : 251 Mio pour
l'API, 404 Mio pour PostgreSQL. Avant la migration 045, le cockpit prenait 7,4 s dans le même essai : il manquait un
index sur les remboursements.

Seuil proposé, à valider : 95 % des lectures sous 2 s avec 20 utilisateurs. Deux écrans ne le tiennent pas.

## Chantiers

| Chantier | PR | État technique | Reste à faire ou à décider |
|---|---|---|---|
| P01 CI et sécurité | #231 à #244 | PASS | Exceptions Trivy à revoir avant le 2027-03-31 |
| P02 Rôles | #243, #245, #256 | PASS | Recette par de vrais utilisateurs (#142) |
| P03 Programmes, produits, enveloppes | #246, #247 | PASS | Règles de chaque guichet |
| P04 Garanties | #251, #252 | PASS | DEC-009 |
| P05 Risques et score | #253, #262 | PASS | DEC-010, DEC-011 ; exposition nette non calculée |
| P06 Connecteur IA | #248 | PASS hors connexion ; passerelle réelle NOT RUN | Désactivé par défaut |
| P07 Lecture des documents | #254, #261, lot OCR | PASS sur des pièces fictives | Seuils à vérifier sur des pièces anonymisées |
| P08 Relevés bancaires | #250 | PASS | Formats réels des banques ; frais et écarts (DEC-005) |
| P09 Trésorerie Kora | #255 | PASS sur données inventées | Connexion réelle BLOCKED : convention |
| P10 Indicateurs | #257 | PASS | Définitions à valider ; le cockpit a les siennes |
| P11 Visites | #258, lot photos | PASS sur Chromium | Indicateurs verts : liste du FODIP ; téléphone réel NOT RUN |
| P12 Annuaire | #259 | PASS | DEC-012 |
| P13 Formations | #260 | PASS | Catalogue et preuves acceptées |
| P14 Qualification | #263 | PASS pour la partie technique | Tous les contrôles BLOCKED ci-dessus |

## Ordre des migrations

032 à 045, toutes additives. La 044 a été fusionnée avant la 043 ; l'outil applique chaque fichier manquant, donc
l'ordre de fusion n'a pas d'effet. L'empreinte SHA-256 de chaque fichier est vérifiée à chaque exécution et figure dans
l'artefact de preuves.

## Risques qui restent

1. Un seul mainteneur : aucune relecture humaine indépendante n'est imposée avant fusion.
2. Les règles financières sont des choix prudents de DSIG, pas des règles du FODIP.
3. Les durées de conservation ne sont pas fixées ; les données de trésorerie, d'annuaire et d'accompagnement ne sont pas
   toutes dans l'export « Mes données ».
4. PostgreSQL est le premier point de saturation.
