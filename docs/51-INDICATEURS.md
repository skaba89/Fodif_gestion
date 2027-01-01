# Indicateurs du portefeuille (P10)

Écran `/direction/indicateurs`, pour la Direction et l'Analyste. Une seule vue PostgreSQL,
`analytics.vw_indicator_facts`, contient une ligne par opération : total, ventilation, détail et export viennent
des mêmes lignes et ne peuvent pas diverger. Aucun service payant.

## Contrat

| Indicateur | Définition | Date filtrée |
|---|---|---|
| Demandé | dossiers déposés, hors brouillons (annulés compris) | dépôt |
| Accordé / refusé | dernière décision du comité | décision |
| Décaissé | décaissements effectués | versement |
| Remboursé | tous les paiements, intérêts compris | paiement |
| Échéances échues | capital et intérêts dont la date est passée | échéance |
| Réglé sur ces échéances | paiements rattachés, plafonnés au dû | échéance |
| Exposition prêts / garanties | situation du jour (voir `48-RISQUES-PORTEFEUILLE.md`) | sans objet |

| Taux | Calcul |
|---|---|
| Approbation | dossiers accordés ÷ dossiers accordés ou refusés |
| Règlement | réglé ÷ échéances échues |

Un taux sans dénominateur est « non calculable », jamais 0 %. Montants exacts, en chaînes décimales.

## Contrôles

- **Concordance :** quatre totaux sont recalculés depuis les tables d'origine et comparés à chaque affichage. Un
  dossier déposé sans date apparaît comme un écart.
- **Export CSV :** 10 000 lignes au plus, tracé dans l'audit, formules de tableur neutralisées.
- Les demandes et décisions ne sont pas rattachées à une banque.

## Différences avec le cockpit

Le cockpit `/direction/tableau-de-bord` n'est pas modifié. Ses chiffres peuvent différer :

- sa période filtre la date de création du financement, pas celle du paiement ;
- son encours déduit tous les remboursements, intérêts compris ;
- son taux de remboursement vaut 0 % quand rien n'est dû, et il compte tous les paiements ;
- ses échéances incluent celles du jour.

Aligner le cockpit sur ce contrat demande l'accord du FODIP sur les définitions.

## Retour arrière

La migration 040 ajoute une vue. L'ancienne version fonctionne avec elle.
