# Garanties (P04, lot 1)

## Trois notions à ne pas confondre

| Produit du programme | Ce que fait l'application |
|---|---|
| Prêt direct | financement, échéancier, décaissements, remboursements |
| Garantie | engagement sur un prêt accordé par une banque ; aucun financement ni décaissement |
| Assistance ou subvention | aucun circuit dédié pour l'instant |

Un dossier d'un programme « Garantie » ne peut plus devenir un financement direct, et inversement.

## Parcours

```text
Proposée → Engagée → Libération demandée → Libérée
        ↘ Refusée          ↘ Engagée (demande annulée)
```

- Le comité doit d'abord avoir approuvé le dossier. La décision reste humaine et motivée.
- L'engagement et la libération exigent un second acteur Direction, règle imposée aussi par PostgreSQL.
- Montant garanti = prêt × quotité, calcul exact arrondi au centième de GNF le plus proche.
- L'engagement consomme l'enveloppe du programme, partagée avec les financements. La libération la rend.
- Les termes ne changent jamais après la proposition. Chaque étape est auditée.
- `ANALYSTE` et `AUDITEUR` ont le droit de lecture ; l'écran existe seulement dans le portail Direction.

## À valider par le FODIP (et le FGPE)

1. Qui garantit : le FODIP, le FGPE ou les deux ?
2. Le montant approuvé par le comité est-il le plafond du **prêt** (choix actuel, prudent) ou du montant garanti ?
3. Quotités et plafonds par bénéficiaire, banque ou secteur : aucun n'est fixé, la valeur et sa source sont saisies.
4. Règle d'arrondi et calcul de la prime : la prime est saisie, jamais calculée.
5. Une garantie échue reste engagée jusqu'à sa libération par deux personnes.

## Pas encore fait

Appel en garantie, indemnisation partielle, recouvrement et clôture ; écrans Comité, Banque et Audit.

## Retour arrière

La migration 035 ajoute une table, une séquence et deux permissions. L'ancienne version fonctionne avec elle,
mais ne compte pas les garanties engagées dans l'enveloppe : n'engager aucun financement sur un programme
« Garantie » pendant un retour arrière.
