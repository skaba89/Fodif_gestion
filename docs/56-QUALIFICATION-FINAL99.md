# Qualification FINAL99

Date : 2027-01-01. Commit de départ de ce lot : `a105eab`. Données fictives.

Ce document décrit huit propositions (PR #267 à #274) **non fusionnées**. Chaque preuve porte le commit sur lequel elle a été
mesurée. Après fusion, la référence est la CI du commit obtenu sur `main` : son artefact `institutional-evidence` en
contient l'empreinte, et les chiffres ci-dessous sont à remplacer par les siens.

« Livré » veut dire codé et testé, pas validé par le FODIP. **FINAL99 reste une cible : aucune note n'est calculée.**

## Avis

| Usage | Avis | Raison |
|---|---|---|
| Démonstration isolée, données fictives | **GO technique sous conditions** | PR fusionnées, CI du commit présenté verte, liste de contrôle de `docs/58` remplie |
| Pilote avec données réelles | **NO-GO** | Portes G1 à G8 et décisions DEC-001 à DEC-013 ouvertes |
| Production nationale | **NO-GO** | G9 non autorisée |

Identité de la démonstration : DSIG, sans logo du FODIP. Le nom FODIP reste écrit dans les textes ; son usage dépend de DEC-008.

## Lot FINAL99 V2

Chaque commit cité est celui dont la CI complète a été vérifiée. « En cours » : voir la PR.

| Chantier | PR | Commit mesuré | CI | Reste |
|---|---|---|---|---|
| P01 Performance, indicateurs | #267 | `c0fc63b` | verte | Seuil et charge visée (DEC-013) ; quatre écarts de définition à trancher |
| P02 IA et lecture des pièces | #270 | `64743f0` | verte | Passerelle réelle BLOCKED ; pièces anonymisées NOT RUN |
| P03 Relevés et trésorerie | #269 | `9cbdecd` | verte | Vrais relevés et Kora BLOCKED ; frais et écarts (DEC-005) |
| P04 Sécurité, données | #268 | `7b06c72` | verte | Pentest (DEC-007), conservation (DEC-004) |
| P05 Rôles et parcours | #272 | — | en cours | Recette par de vrais utilisateurs (#142) |
| P06 Sauvegarde, retour arrière | #271 | `b662f6c` | verte | Hébergement, délais de reprise (DEC-001 à DEC-003) |
| P07 Écrans, identité | #273 | — | en cours | Téléphone et lecteur d'écran réels NOT RUN |
| P08 Démonstration, preuves | #274 | — | en cours | Répétition par une personne, poste Windows NOT RUN |

Les sept premières branches fusionnent entre elles sans conflit. Cette version assemblée a été essayée sur un poste de développement,
pas en CI : 557 tests unitaires et 228 tests d'intégration réussis ; 34 tests d'intégration **NOT RUN** faute d'image
MinIO sur ce poste ; les neuf étapes de la démonstration jouées sans erreur serveur.

## Contrôles

| Contrôle | État | Preuve |
|---|---|---|
| Tests unitaires de l'API | PASS | 436 au départ ; 462 à 531 selon la PR ; 557 une fois assemblées |
| Intégration PostgreSQL et MinIO | PASS | 230 à 241 selon la PR (224 au départ) |
| Parcours navigateur, ordinateur et mobile simulé | PASS sur #267 à #271 | 179 réussis, 24 ignorés ; #272 supprime ces 24 cas |
| Couverture de l'API, unitaires et intégration réunis | PASS | 85,9 % des lignes, 78,3 % des branches (#267) |
| CodeQL, dépendances, licences, secrets, images | PASS avec réserve | **3** exceptions après #268, contre 8 |
| Sauvegarde puis restauration | PASS | contenu comparé, avec le vrai MinIO en CI (#271) |
| Retour à la version précédente, panne de PostgreSQL ou des fichiers | PASS sur plateforme jetable | `docs/63` (#271) |
| SBOM signés | PASS | artefact `sboms` de chaque CI |
| Charge en lecture | Mesurée, seuil à fixer | tableau ci-dessous |
| Charge en écriture | Partielle | remboursements mesurés ; dépôts et garanties NOT RUN |
| Test d'intrusion externe | BLOCKED | prestataire et périmètre à choisir (DEC-007) |
| KMS, hébergement, sauvegarde hors site, RPO et RTO | BLOCKED | DEC-001 à DEC-003 |
| Lecteur d'écran et téléphone réels | NOT RUN | — |
| Commandes sous Windows PowerShell 5.1 | NOT RUN | aucun poste Windows disponible |
| Recette métier signée | BLOCKED | modèle prêt dans `docs/templates/` |

La CI exécute les tests unitaires deux fois, seuls puis avec l'intégration : ils ne sont comptés qu'une fois ici.

## Charge mesurée

5 000 dossiers, 1 500 financements, 18 000 échéances, 1 600 lectures, 20 en même temps, aucune erreur. Avant et après sur
la même machine de 4 cœurs, outil de mesure compris ; dernière colonne : CI de #267. Ces durées ne prédisent pas celles
d'un hébergement.

| Écran | p95 avant | p95 après | p95 après, CI |
|---|---:|---:|---:|
| Cockpit Direction | 3,2 s | 1,2 s | 1,0 s |
| Indicateurs par région | 3,3 s | 1,4 s | 1,2 s |
| Financements | 2,1 s | 0,6 s | 0,5 s |
| Notifications | 1,9 s | 0,5 s | 0,4 s |
| Risques | 1,9 s | 0,8 s | 0,7 s |
| Détail d'un indicateur | 1,7 s | 0,6 s | 0,5 s |
| File de l'agent | 1,6 s | 0,5 s | 0,4 s |
| Synthèse de l'agent | 1,5 s | 0,4 s | 0,4 s |

Lectures par seconde : 11,9 avant, 35,9 après. Le débit plafonne ensuite : à 100 lectures simultanées, l'écran le plus lent met
4,7 s, sans erreur. PostgreSQL reste la limite. Seuil proposé, à valider : 95 % des lectures sous 2 s avec 20 utilisateurs.

## Exceptions de sécurité

Acceptées jusqu'au 2027-03-31, sans prolongation. Le 1er avril, celles qui restent bloquent de nouveau la CI.

| CVE | État après #268 |
|---|---|
| CVE-2023-45853 (critique), CVE-2026-16742, CVE-2026-91094, CVE-2026-41992, CVE-2026-9538 | Retirées : les paquets ne sont plus dans les images |
| CVE-2026-54369 (`libacl1`), CVE-2025-69720 (`libtinfo6`), CVE-2026-146838 (`libc6`) | Restent acceptées, toutes de gravité haute |

## Où trouver chaque preuve

| Preuve | Emplacement |
|---|---|
| Commit, résultat de chaque contrôle, empreinte des migrations | artefact `institutional-evidence` de la CI |
| CodeQL | onglet Security de GitHub |
| SBOM et leur signature | artefact `sboms` |
| Scan des images et exceptions | journal « Docker Compose, Playwright et audit des images », fichier `.trivyignore` |
| Couverture | artefacts `api-coverage` et `api-coverage-combined` |
| Charge | artefact `load-report`, `docs/60` |
| Restauration, retour arrière, pannes | même journal, `docs/63` |
| Matrice des rôles et des parcours | `docs/62`, `docs/audits/MATRICE-ROLES-ROUTES.md` |
| Captures | `docs/audits/captures-ux/`, `docs/demo/maquette.html` |
| Décisions à obtenir et responsables côté FODIP | `docs/28-REGISTRE-DECISIONS-HOMOLOGATION.md` |

## Lot précédent (PR #231 à #266)

| Chantier | PR | État technique | Reste à faire ou à décider |
|---|---|---|---|
| P01 CI et sécurité | #231 à #244 | PASS | Voir « Exceptions de sécurité » |
| P02 Rôles | #243, #245, #256 | PASS | Recette par de vrais utilisateurs (#142) |
| P03 Programmes, produits, enveloppes | #246, #247 | PASS | Règles de chaque guichet |
| P04 Garanties | #251, #252 | PASS | DEC-009 |
| P05 Risques et score | #253, #262 | PASS | DEC-010, DEC-011 ; exposition nette non calculée |
| P06 Connecteur IA | #248 | PASS hors connexion ; passerelle réelle NOT RUN | Désactivé par défaut |
| P07 Lecture des documents | #254, #261, #265 | PASS sur des pièces fictives | Seuils à vérifier sur des pièces anonymisées |
| P08 Relevés bancaires | #250 | PASS | Formats réels des banques ; frais et écarts (DEC-005) |
| P09 Trésorerie Kora | #255 | PASS sur données inventées | Connexion réelle BLOCKED : convention |
| P10 Indicateurs | #257 | PASS | Définitions à valider ; le cockpit a les siennes |
| P11 Visites | #258, #266 | PASS sur Chromium | Indicateurs verts : liste du FODIP ; téléphone réel NOT RUN |
| P12 Annuaire | #259 | PASS | DEC-012 |
| P13 Formations | #260 | PASS | Catalogue et preuves acceptées |
| P14 Qualification | #263 | PASS pour la partie technique | Tous les contrôles BLOCKED ci-dessus |

## Ordre des migrations

032 à 047, toutes additives ; le lot V2 n'en ajoute aucune. La 044 a été fusionnée avant la 043 ; l'outil applique chaque fichier manquant, donc
l'ordre de fusion n'a pas d'effet. L'empreinte SHA-256 de chaque fichier est vérifiée à chaque exécution et figure dans
l'artefact de preuves.

## Risques qui restent

1. Un seul mainteneur : aucune relecture humaine indépendante n'est imposée avant fusion.
2. Les règles financières sont des choix prudents de DSIG, pas des règles du FODIP.
3. Les durées de conservation ne sont pas fixées : rien n'est purgé. L'export « Mes données » est complété par #268.
4. PostgreSQL est le premier point de saturation.
5. Le cockpit et les indicateurs n'ont pas les mêmes définitions de l'encours et du taux de remboursement.
6. Avant #273, ouvrir un dossier côté Agent inscrivait de faux téléchargements dans le journal d'audit.
