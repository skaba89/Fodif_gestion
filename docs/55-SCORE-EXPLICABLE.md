# Score explicable, données manquantes et mesure des écarts

Complète `docs/10-SCORING-COMITE.md`. Le score aide l'instruction ; la décision reste celle du comité.

## Calcul

- Total = 100 × somme (note ÷ maximum × poids) ÷ somme des poids, arrondi une seule fois, au centième.
- Le calcul se fait en entiers exacts. L'ancien calcul en nombres flottants donnait 0,01 point d'erreur sur 1,4 % de
  notes tirées au hasard, et pouvait dépendre de l'ordre des critères. Les scores déjà enregistrés ne sont pas modifiés.
- Seuils (75 et 50), critères et poids inchangés : ils restent à valider par le FODIP.

## Ce que l'agent précise pour chaque critère

| Information | Effet |
|---|---|
| Provenance (pièce, déclaration, visite, entretien, analyse) | Affichée au comité ; « non précisée » sinon |
| Donnée manquante | Explication obligatoire ; la note saisie ne change pas |
| Justification | Affichée au comité |

Quand une donnée manque, l'écran donne le score le plus bas et le plus haut possibles. Si le niveau de risque change
entre les deux, c'est écrit.

## Historique

`scores_calculs` garde chaque calcul avec le modèle, les poids, les notes et l'auteur. Ces lignes ne peuvent être ni
modifiées ni supprimées. Les calculs antérieurs à la migration 044 n'y figurent pas.

## Caractéristiques personnelles

La base refuse un critère dont le nom évoque le genre, l'ethnie, la religion, la nationalité, le handicap ou la
situation familiale. Ce filtre porte sur le nom du critère : il ne relit pas les justifications écrites.

## Mesure (`/direction/scoring`)

- Écart au score moyen par région, secteur, taille et genre du dirigeant principal, pour les groupes d'au moins
  5 dossiers.
- Stabilité : différence entre le premier et le dernier calcul d'un même dossier avec le même modèle.
- Recommandation du modèle comparée à la dernière décision humaine.

Un écart n'est pas la preuve d'un biais : il indique où regarder.

## Migration et retour arrière

La migration 044 n'ajoute que des colonnes facultatives, une table et une contrainte. L'ancienne version de
l'application fonctionne avec elle ; il n'y a rien à retirer pour revenir en arrière.

## À décider par le FODIP

- Poids, seuils et critères avant tout usage réel.
- Provenance et justification obligatoires ou non.
- Effectif minimal d'un groupe, et écart à partir duquel une revue est demandée.
- Accord du référent données personnelles pour la mesure par genre.
