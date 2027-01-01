# Produits financiers et lignes bancaires

## Notions

| Notion | Où elle est portée |
|---|---|
| Programme ou guichet | `programmes_fodip` (existant) |
| Produit : prêt direct, garantie, cofinancement, assistance | `programmes_fodip.type_produit` |
| Enveloppe | `programmes_fodip.enveloppe_totale` (voir doc 43) |
| Ligne bancaire et sa convention | `programme_lignes_bancaires` |
| Version des règles | `programme_regles_versions` (existant) |

## Règles

- Les programmes existants restent « À qualifier » : aucun produit n'est deviné à la place du FODIP.
- Le produit ne change plus dès qu'un dossier est déposé.
- Une ligne porte une banque, une référence de convention, un montant, des dates d'effet et une source.
- Une ligne est créée en brouillon, puis validée par un second acteur Direction. Ses termes ne se
  modifient jamais, même en base : un avenant est une nouvelle ligne.
- Le total des lignes validées ne dépasse pas l'enveloppe, y compris en cas de validations simultanées.
- Une ligne archivée libère son montant.

## API (droits `program.manage`, puis `program.approve` pour valider ou archiver)

```text
GET  /programs/management/:id/bank-lines
POST /programs/management/:id/bank-lines
POST /programs/management/:id/bank-lines/:lineId/approve
POST /programs/management/:id/bank-lines/:lineId/archive
```

## Limites

- Un financement n'est pas encore rattaché à une ligne : la consommation par banque n'est pas calculée.
- La date de fin d'une ligne est informative ; une ligne expirée compte jusqu'à son archivage.
- Aucune ligne UBA, Ecobank ou autre n'est créée : montants et conventions restent à fournir par le FODIP.

## Retour arrière

Revenir au code précédent suffit : il ignore la colonne et la table ajoutées par la migration 033.
