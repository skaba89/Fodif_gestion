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

## Avis

| Usage | Avis |
|---|---|
| Démonstration isolée, données fictives | Voir `docs/56-QUALIFICATION-FINAL99.md` |
| Pilote avec données réelles | **NO-GO** tant que les prérequis ne sont pas signés |
| Production nationale | **NO-GO** |
