# Calculs GNF exacts

## Règle

Les montants sont stockés en `NUMERIC(20,2)`. L'API les calcule en centièmes entiers (`BigInt`) avec
`apps/api/src/money.js`. Aucun plafond, solde ou rapprochement ne passe par un calcul en virgule
flottante, et aucune tolérance n'est appliquée.

| Calcul | Règle |
|---|---|
| Plafond de décaissement et de remboursement | comparaison au centième, sous verrou `FOR UPDATE` |
| Statut d'une échéance | `PAYEE` dès que la somme exacte atteint le montant dû |
| Échéancier | capital réparti puis soldé sur la dernière échéance ; intérêt arrondi au centième, demi vers le haut |
| Décision du comité | montant approuvé inférieur ou égal au montant demandé, au centième |
| Rapprochement bancaire | égalité exacte des deux montants |

Un montant saisi ne peut pas dépasser 10 000 milliards GNF : au-delà, un nombre JSON ne garantit plus
le centième. La requête est alors refusée (400).

## Défaut corrigé

Une échéance de 413 524,19 GNF réglée par 142 350,27 puis 271 173,92 restait `PARTIELLEMENT_PAYEE` :
la somme en virgule flottante donnait 413 524,18999…. Le montant payé enregistré, lui, était juste.

Les échéances déjà touchées ne sont pas corrigées automatiquement. Requête de contrôle, en lecture
seule :

```sql
SELECT e.id, e.montant_total_du, SUM(r.montant_paye) AS paye
FROM echeances e JOIN remboursements r ON r.echeance_id = e.id
WHERE e.statut = 'PARTIELLEMENT_PAYEE'
GROUP BY e.id HAVING SUM(r.montant_paye) >= e.montant_total_du;
```

## Limites

- Les réponses de l'API gardent des nombres JSON, pour ne pas casser les écrans. Les passer en chaînes
  décimales est un changement de contrat à traiter séparément.
- Les indicateurs (`analytics`) restent convertis en nombres pour l'affichage ; leurs sommes de base
  sont faites par PostgreSQL.
- Les échéanciers déjà enregistrés ne sont pas recalculés.

Retour arrière : `git revert`, aucune migration.
