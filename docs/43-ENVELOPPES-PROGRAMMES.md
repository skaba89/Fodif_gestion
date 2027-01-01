# Enveloppes des programmes

## Règle

Quand un programme a une enveloppe, la somme des montants accordés par ses financements ne peut pas la
dépasser. Le contrôle est exact au centime et fait par l'API à la création du financement, sous verrou
du programme : deux signatures simultanées ne consomment pas deux fois le même solde.

| Cas | Résultat |
|---|---|
| Total égal à l'enveloppe | accepté |
| Total supérieur à l'enveloppe | refusé (409), rien n'est créé |
| Programme sans enveloppe | aucune limite |
| Enveloppe abaissée sous le montant engagé | refusée (409) |

L'écran Direction affiche l'enveloppe et le montant engagé.

## À confirmer par le FODIP

- L'enveloppe est consommée à la création du financement, pas à la décision du comité.
- Un remboursement ne reconstitue pas l'enveloppe.

## Données existantes

Aucun financement n'est modifié. Programmes déjà en dépassement, en lecture seule :

```sql
SELECT p.code, p.enveloppe_totale, SUM(f.montant_accorde) AS engage
FROM programmes_fodip p
JOIN dossiers_financement d ON d.programme_id = p.id
JOIN financements f ON f.dossier_id = d.id
GROUP BY p.id HAVING SUM(f.montant_accorde) > p.enveloppe_totale;
```

## Retour arrière

`git revert` du commit ; aucune migration.
