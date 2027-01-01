# Performance des lectures et contrat des indicateurs

Date : 2027-01-01. Base de comparaison : `a105eab`. Données fictives : 5 000 dossiers, 1 500 financements,
18 000 échéances. Mesures faites sur une machine de 4 cœurs qui héberge aussi l'API et l'outil de mesure.
**Ces durées ne prouvent aucune capacité nationale.** Celles de la CI figurent dans l'artefact `load-report` de chaque exécution.

## Causes trouvées (`EXPLAIN (ANALYZE, BUFFERS)`)

| Cause | Mesure | Correction |
|---|---|---|
| PostgreSQL compilait chaque requête d'analyse (JIT) | 170 ms sur 442 ms pour une ventilation par région | JIT coupé sur les connexions de l'API |
| La vue des indicateurs était lue trois fois par affichage | 3 × 44 000 lignes | Une lecture : totaux, ventilation et contrôles |
| Le cockpit lisait huit fois les dossiers et six fois les financements | 22 requêtes par affichage | Une lecture par source et par appel |
| La liste des financements additionnait les 1 500 prêts pour en afficher 20 | 223 ms seul | La page est choisie avant les additions |

Aucun index ajouté : les plans n'en réclament pas. Aucun cache, aucune dépendance, aucune migration.

## Avant et après, même machine, 20 lectures simultanées

| Route | p95 avant | p95 après |
|---|---:|---:|
| Cockpit Direction | 3 192 ms | 1 156 ms |
| Indicateurs par région | 3 262 ms | 1 410 ms |
| Financements | 2 091 ms | 582 ms |
| Notifications | 1 941 ms | 495 ms |
| Risques | 1 908 ms | 783 ms |
| Détail d'un indicateur | 1 703 ms | 586 ms |
| File de l'agent | 1 604 ms | 458 ms |
| Synthèse de l'agent | 1 489 ms | 422 ms |

| Ensemble | Avant | Après |
|---|---:|---:|
| Lectures par seconde | 11,9 | 35,9 |
| Requêtes PostgreSQL de plus de 500 ms | 635 | 168 |
| CPU maximal de PostgreSQL | 388 % | 363 % |
| Mémoire maximale de PostgreSQL | 363 Mio | 174 Mio |
| Erreurs | 0 | 0 |

La cible proposée (p95 sous 2 s à 20 lectures simultanées) est tenue ici sur les huit routes. Le processeur reste presque saturé
pendant l'essai : il fait trois fois plus de travail utile, il n'a pas de réserve.

## Au-delà de 20

| Lectures simultanées | Par seconde | p95 le plus lent | Erreurs |
|---:|---:|---:|---:|
| 50 | 33,2 | 2,5 s (cockpit) | 0 |
| 100 | 37,2 | 4,7 s (cockpit) | 0 |

Le débit plafonne vers 35 lectures par seconde ; au-delà, les demandes attendent. `scripts/load-test.mjs` saute le palier suivant
dès une erreur ou un p95 au-delà de 10 s.

## Écritures concurrentes

Vingt remboursements fictifs envoyés deux fois en même temps avec la même clé : aucun montant faux. Dix paiements simultanés de la
même échéance : un seul accepté, solde exact. p95 : 277 ms. La charge sur les dépôts de dossiers et les garanties est **NOT RUN** ;
leur concurrence est vérifiée par les tests d'intégration, à deux demandes simultanées.

## Exactitude

126 réponses JSON (cockpit, indicateurs, détail, export, risques, financements, avec et sans filtres) sont identiques avant et après.
Seul changement : à date de modification égale, l'ordre des lignes est désormais fixe, ce qui évite de voir un prêt sur deux pages.

## Divergences entre le cockpit et les indicateurs

Elles ne sont **pas corrigées** : chacune change un chiffre de direction. Proposition DSIG, à valider par le FODIP.

| Sujet | Cockpit aujourd'hui | Indicateurs aujourd'hui | Définition proposée | Test de réconciliation |
|---|---|---|---|---|
| Période des décaissements et remboursements | date de création du financement | date du versement ou du paiement | date de l'opération | somme des mois = total de l'année |
| Encours | décaissé moins tout remboursement, intérêts compris | décaissé moins capital remboursé | capital seul | encours = exposition des prêts |
| Taux de remboursement | tous les paiements ÷ dû ; 0 % si rien n'est dû | réglé, plafonné au dû ÷ échu ; « non calculable » | celle des indicateurs | taux absent quand rien n'est échu |
| Échéances du jour | comprises | exclues | exclues : le jour n'est pas fini | échéance du jour absente du retard |

Ces chiffres ne sont donc pas comparables d'un écran à l'autre tant que la décision n'est pas prise.

## Rejouer

Sur une plateforme jetable seulement : `LOAD_TEST_DISPOSABLE=yes bash scripts/load-test.sh load-report`.

## Retour arrière

Revenir à l'image précédente. Aucune donnée ni structure n'est modifiée.
