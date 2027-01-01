# 28 — Registre des décisions d'homologation

## Règle de tenue

Ce registre suit les arbitrages qui ne peuvent pas être pris par le code. Une décision reste
**À instruire** tant qu'elle ne possède pas de propriétaire nommé, une échéance, une option
retenue, une date de validation et un lien vers le procès-verbal signé.

La fusion d'une modification de ce registre ne remplace jamais la signature de l'autorité
compétente. Les comptes rendus utilisent `docs/templates/DECISION-INSTITUTIONNELLE.md`.

## Registre initial

| Référence | Décision | Porte | Autorité proposée | Statut | Échéance | Preuve |
|---|---|---|---|---|---|---|
| DEC-001 | Hébergeur et région d'hébergement | G6 | Direction / DSI | À instruire | À fixer | — |
| DEC-002 | Gestionnaire de secrets et KMS | G4, G6 | RSSI / DSI | À instruire | À fixer | — |
| DEC-003 | RPO, RTO, sauvegarde hors site et PRA | G7 | Direction / exploitation | À instruire | À fixer | — |
| DEC-004 | Conservation et purge par catégorie de données | G5 | Juridique / DPO | À instruire | À fixer | — |
| DEC-005 | Écarts, frais, devises et agrégats comptables | G3 | Direction financière | À instruire | À fixer | — |
| DEC-006 | FODIP seul ou plateforme multi-organismes | G6 | Direction générale | À instruire | À fixer | — |
| DEC-007 | Prestataire, périmètre et critères du pentest | G4 | RSSI / DSI | À instruire | À fixer | — |
| DEC-008 | Nom du produit, usage du nom et du logo FODIP | G9 | Direction générale / juridique | À instruire | À fixer | — |
| DEC-009 | Garanties : garant, quotités, plafonds, prime (`docs/47`) | G3 | Direction financière, avec le FGPE | À instruire | À fixer | — |
| DEC-010 | Scoring : critères, poids, seuils, mesure par genre (`docs/55`) | G2, G5 | Direction / comité / DPO | À instruire | À fixer | — |
| DEC-011 | Seuils de concentration et de retard, ordre d'imputation (`docs/48`) | G3 | Direction financière | À instruire | À fixer | — |
| DEC-012 | Textes d'accord : visites, annuaire, trésorerie (`docs/50`, `52`, `53`) | G5 | Juridique / DPO | À instruire | À fixer | — |
| DEC-013 | Temps de réponse acceptables et nombre d'utilisateurs simultanés | G8 | DSI / métiers | À instruire | À fixer | — |

## États autorisés

- **À instruire** : options et impacts non consolidés ;
- **Proposée** : dossier complet soumis à l'autorité ;
- **Validée** : décision datée et signée, preuve reliée ;
- **Rejetée** : option refusée avec motif et nouvelle action ;
- **Remplacée** : décision supersédée, avec référence vers sa remplaçante.

## Conditions de clôture

Une ligne ne passe à **Validée** que si le PV indique au minimum : le décideur, les participants,
les options étudiées, l'option retenue, les motifs, les impacts budgétaires et opérationnels, les
risques acceptés, le responsable d'exécution et la date d'effet.
