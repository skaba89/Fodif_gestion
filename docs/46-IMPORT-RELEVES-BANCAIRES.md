# Import des relevés bancaires (P08)

## Parcours

1. Un acteur Direction choisit la banque et importe un fichier CSV.
2. Le serveur contrôle toutes les lignes. Une seule erreur refuse le fichier entier, avec le numéro de ligne.
3. Un **second** acteur Direction ouvre l'import, puis l'intègre ou le rejette avec un motif.
4. Les mouvements intégrés rejoignent la file de contrôle existante. **Rien n'est rapproché automatiquement.**

`ANALYSTE` et `AUDITEUR` consultent les imports sans pouvoir agir.

## Format `FODIP-CSV-V1`

UTF-8, séparateur `;`, 500 mouvements et 80 000 caractères au plus.

```
reference;date_operation;date_valeur;sens;montant;libelle
VIR-0001;2026-12-01;2026-12-02;DEBIT;1500000,50;Libellé facultatif
```

Dates `AAAA-MM-JJ` ; sens `DEBIT` ou `CREDIT` ; montant en GNF sans séparateur de milliers, 2 décimales au
plus. Le format est enregistré avec chaque import : une autre disposition portera un autre nom.

## Garanties

- Montants exacts, jamais convertis en nombre flottant.
- Même fichier refusé deux fois pour une banque (empreinte SHA-256), sauf après un rejet.
- Référence déjà connue : ignorée si date, sens et montant sont identiques ; sinon tout l'import est refusé.
- Double validation, contenu figé et décision définitive imposés aussi par PostgreSQL.
- Import, intégration et rejet tracés dans le journal d'audit.

## Limites

- Les formats propres à UBA, Ecobank ou une autre banque ne sont pas traités : il faut des exemples anonymisés.
- Frais, écarts et regroupements 1:n ou n:1 restent refusés tant que le FODIP n'a pas validé la règle comptable.
- La saisie manuelle d'un mouvement et le rapprochement exact restent faits par une seule personne, comme avant.

## Retour arrière

La migration 034 ajoute une table et ne modifie aucune donnée. L'ancienne version de l'application fonctionne
avec elle ; les mouvements déjà intégrés restent valides.
