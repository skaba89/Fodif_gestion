# Séparation des pouvoirs du super administrateur

## Décision

`SUPER_ADMIN` administre la plateforme et ne participe à aucune opération métier. Avant la migration
032, il recevait toutes les permissions : un seul compte technique pouvait noter, approuver, signer et
décaisser le même dossier.

| Domaine | Avant | Après |
|---|---|---|
| Comptes, rôles, droits des personnes, relances | autorisé | autorisé |
| Journal d'audit, tableau de bord | lecture | lecture |
| Instruction, score, décision du comité | autorisé | refusé |
| Financements, décaissements, remboursements, rapprochements | autorisé | refusé |
| Programmes : proposition, gestion, approbation | autorisé | refusé |

Le contrôle est fait par l'API (permissions et rôles exigés). Les portails Agent, Comité et Direction
ne sont plus ouverts à ce rôle, pour ne pas afficher d'action refusée.

Un compte ne peut plus cumuler `SUPER_ADMIN` et un autre rôle (`SUPER_ADMIN_ROLE_EXCLUSIVE`, 400).

## Effet à la mise à jour

- Les sessions ouvertes des super administrateurs sont coupées : ils se reconnectent.
- L'approbation d'un programme ou l'exécution d'un décaissement demande deux comptes Direction distincts.
- Un compte qui cumule déjà des rôles garde ses rôles métier, à séparer à la main. Contrôle en lecture
  seule :

```sql
SELECT u.id FROM utilisateurs u
JOIN utilisateur_roles ur ON ur.utilisateur_id = u.id
JOIN roles r ON r.id = ur.role_id
GROUP BY u.id HAVING COUNT(*) > 1 AND BOOL_OR(r.code = 'SUPER_ADMIN');
```

## Limite restante

Un super administrateur peut toujours créer un compte métier distinct. Cette création est inscrite au
journal d'audit ; la faire valider par une seconde personne reste à décider avec le FODIP.

## Retour arrière

Revenir au code précédent, puis ajouter une migration qui rend à `SUPER_ADMIN` les permissions listées
dans `032_super_admin_separation_of_duties.sql`. Aucune donnée métier n'est modifiée.
