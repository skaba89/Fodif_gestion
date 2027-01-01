# Exposition et risques du portefeuille (P05)

Écran `/direction/risques` : Direction et Analyste. L'Auditeur a le droit de lecture sur l'API. Ces mesures
éclairent une décision humaine ; elles n'acceptent et ne refusent aucun dossier.

## Définitions

| Mesure | Calcul exact en GNF |
|---|---|
| Exposition d'un prêt | décaissements effectués − capital remboursé |
| Capital remboursé | par échéance, le paiement couvre d'abord les intérêts, puis le capital |
| Exposition d'une garantie engagée | montant garanti − recouvrements validés |
| Exposition d'une garantie libérée | indemnités versées − recouvrements validés |
| Concentration | part de l'exposition brute par emprunteur, banque, secteur et région |
| Retard | prêts classés selon leur plus vieille échéance impayée : 1–30, 31–90, plus de 90 jours |
| Scénario fictif | N plus gros emprunteurs en défaut × perte supposée |

- Les données manquantes sont comptées et affichées, jamais devinées.
- Un paiement sans échéance n'est pas déduit : il est signalé.
- Genre, âge, origine ou tout autre attribut personnel ne sont ni lus ni utilisés.
- Aucun seuil n'est fixé par défaut. Un seuil cite sa source et exige deux acteurs Direction. L'alerte se
  déclenche strictement au-dessus.
- Un instantané fige les mesures ; la base refuse toute modification.

## À valider par le FODIP

1. Ordre d'imputation : intérêts puis capital.
2. Seuils de concentration et de retard, et tranches de retard.
3. Exposition **nette** : non calculée, faute de règle sur les sûretés et provisions.
4. Concentration par groupe d'entreprises : il faut un référentiel de groupes validé.

## Pas encore fait

Score explicable (données manquantes, provenance, version) et mesure de biais et de stabilité : le scoring
versionné existant n'est pas modifié. Le cockpit affiche les impayés selon sa propre définition
(échéances d'aujourd'hui incluses), les deux montants peuvent donc différer.

## Retour arrière

La migration 037 ajoute une vue, deux tables et deux permissions. L'ancienne version fonctionne avec elle.
