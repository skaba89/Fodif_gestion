# Synthèse pour le sponsor

FODIP Digital 360 est un nom proposé, à valider par le FODIP. Le produit appartient à DSIG Consulting. Il n'est ni
officiel, ni homologué, ni déployé au FODIP.

## Ce qu'il apporte

Un seul dossier, de la demande au remboursement, avec la trace de chaque décision. Le comité décide ; ni le score ni
l'IA n'approuvent ou ne refusent.

## Indicateurs du pilote

Aucune valeur de départ n'est connue : elle se mesure avec le FODIP pendant le premier mois. Aucun gain n'est promis.

| Indicateur | Source |
|---|---|
| Délai entre dépôt et décision | historique des statuts |
| Dossiers complets au premier dépôt | pièces et demandes de complément |
| Scores sans donnée manquante | `/direction/scoring` |
| Mouvements bancaires rapprochés | `/direction/rapprochements` |
| Part des échéances échues réglées | `/direction/indicateurs` |
| Entreprises visitées après financement | `/direction/visites` |

La valeur de départ et la cible de chaque ligne sont à fixer ensemble ; elles sont vides aujourd'hui.

## Ce qui est prouvé, et ce qui ne l'est pas

| Sujet | Prouvé sur données fictives | Pas prouvé |
|---|---|---|
| Parcours | Un dossier suivi du dépôt à l'audit, par sept comptes | Usage par de vrais agents |
| Accès | Refus vérifiés pour 8 rôles | Test d'intrusion externe |
| Pièces | Lecture assistée, ressaisie obligatoire sur un scan | Vraies pièces, même anonymisées |
| Banque et trésorerie | Relevé et chiffres inventés | Connexion à une banque, au FGPE ou à Kora Finance |
| Continuité | Sauvegarde, restauration, retour à la version précédente | Hébergement définitif, délais engagés |
| Charge | 20 lectures simultanées sous 2 s, 100 sans erreur | Capacité nationale |

## Offre en quatre lots

Découpage proposé par DSIG, à discuter. Le devis suit l'atelier.

| Lot | Contenu | Se termine par |
|---|---|---|
| 1. Cadrer | Atelier, règles de gestion, mesure de départ, plan du pilote | Périmètre signé |
| 2. Instruire | Demandes, pièces, lecture assistée, score, comité | Recette sur données fictives |
| 3. Financer et garantir | Prêts, garanties, échéances, rapprochement, risques | Contrôle des montants par la Direction financière |
| 4. Suivre et exploiter | Visites, indicateurs, audit, formation, support, sauvegardes | Essai de restauration et bilan |

## Pilote proposé : 90 jours

| Jours | Travail | Sortie |
|---|---|---|
| 1 à 30 | Décisions, hébergement, comptes nominatifs, mesure de départ, recette sur données fictives | PV de recette |
| 31 à 60 | Un programme, une région, une banque ; double tenue avec le processus actuel | Revue hebdomadaire des écarts |
| 61 à 90 | Mesures finales, essai de restauration, bilan | Décision de poursuivre, corriger ou arrêter |

Les jours ne commencent qu'une fois les prérequis signés. À tout moment, le processus actuel du FODIP peut reprendre
seul.

## Prérequis

1. Sponsor et comité Go/No-Go nommés.
2. Décisions du registre `docs/28-REGISTRE-DECISIONS-HOMOLOGATION.md` signées.
3. Test d'intrusion externe réalisé et écarts bloquants corrigés.
4. Hébergement, sauvegarde hors site, support et astreinte en place.
5. Accord du référent données personnelles, durées de conservation comprises.
6. Conventions avec la banque pilote et, si besoin, avec le FGPE.

Le budget n'est pas estimé ici : il dépend de l'hébergement et du prestataire de sécurité retenus.

## Prochaine étape

Un atelier d'une demi-journée avec la Direction, l'instruction, la Direction financière et la DSI, pour choisir le programme, la
région, la banque et les indicateurs du pilote. Supports : `docs/demo/presentation.pptx` et `docs/demo/maquette.html`.

## Avis

| Usage | Avis |
|---|---|
| Démonstration isolée, données fictives | Voir `docs/56-QUALIFICATION-FINAL99.md` |
| Pilote avec données réelles | **NO-GO** tant que les prérequis ne sont pas signés |
| Production nationale | **NO-GO** |
