# Garanties (P04)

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
- `ANALYSTE`, `AUDITEUR` et `COMITE_FINANCEMENT` consultent. La banque voit seulement ses propres garanties
  engagées, sans les comptes FODIP qui les ont traitées.

## Appel, indemnité, recouvrement

1. La banque déclare un appel sur sa garantie engagée : référence, date du défaut, montant, motif. La Direction
   peut aussi le saisir pour elle.
2. Une autre personne de la Direction l'accepte, en totalité ou en partie, ou le rejette, avec un motif.
3. La Direction enregistre les indemnités versées, puis les sommes recouvrées. Un second acteur valide chacune.
   **L'application n'envoie aucun paiement.**
4. La garantie peut être libérée quand aucun appel n'est en attente et que chaque montant accepté est versé.

| Limite | Contrôle |
|---|---|
| Total accepté | au plus le montant garanti |
| Indemnités d'un appel | au plus le montant accepté |
| Recouvrements d'un appel | au plus les indemnités validées ; possibles après la libération |
| Date du défaut | dans la période de garantie, jamais dans le futur |

## À valider par le FODIP (et le FGPE)

1. Qui garantit : le FODIP, le FGPE ou les deux ?
2. Le montant approuvé par le comité est-il le plafond du **prêt** (choix actuel, prudent) ou du montant garanti ?
3. Quotités et plafonds par bénéficiaire, banque ou secteur : aucun n'est fixé, la valeur et sa source sont saisies.
4. Règle d'arrondi et calcul de la prime : la prime est saisie, jamais calculée.
5. Une garantie échue reste engagée jusqu'à sa libération par deux personnes.
6. Après la libération, les indemnités versées restent consommées dans l'enveloppe ; les recouvrements ne la
   reconstituent pas.
7. Un défaut survenu après l'échéance n'est pas couvert. Aucun délai de déclaration n'est imposé à la banque.

## Retour arrière

Les migrations 035 et 036 ajoutent trois tables, une séquence et trois permissions. L'ancienne version fonctionne avec elle,
mais ne compte pas les garanties engagées dans l'enveloppe : n'engager aucun financement sur un programme
« Garantie » pendant un retour arrière.
