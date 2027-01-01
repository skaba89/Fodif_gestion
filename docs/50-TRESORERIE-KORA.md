# Trésorerie mensuelle et partage Kora Finance (P09)

Une PME peut fournir ses totaux mensuels de trésorerie, à la main ou par partage. C'est facultatif : leur
absence n'entraîne aucun refus, et ils n'alimentent ni le score ni une décision.

**Aucun lien réel avec Kora Finance n'existe.** Le seul connecteur est fictif (`KORA_CONNECTOR=synthetic`) ; ses
chiffres sont inventés et marqués « données fictives ». Par défaut, le partage est désactivé.

## Contrat, version 1

| Champ | Règle |
|---|---|
| `version`, `devise` | `1`, `GNF` |
| `entreprise` | celle qui a consenti, sinon tout est refusé |
| `arreteAt` | date d'arrêté, jamais future |
| `mois[]` | 12 au plus : `mois`, `soldeDebut`, `encaissements`, `decaissements`, `soldeFin`, `complet` |

- Montants en chaînes décimales exactes. Début + encaissements − décaissements = fin, au centime.
- Le solde de fin d'un mois doit être le solde de début du suivant.
- Un champ en plus (opération, client, compte) fait refuser toute la réponse.

## Consentement

- Donné par la PME, avec la version du texte affiché. Un seul partage actif par entreprise.
- **Retrait :** les totaux reçus sont supprimés aussitôt ; les dates d'accord et de retrait restent comme preuve.
- Un retrait pendant une lecture empêche l'enregistrement.
- L'audit ne contient aucun montant.

Seul l'agent dont la charge contient un dossier de l'entreprise peut lire ses totaux.

## Panne ou incohérence

Rien n'est enregistré et les mois précédents restent, avec leur date d'arrêté. Délai maximal : 10 s. La saisie
manuelle reste toujours possible.

## Avant une intégration réelle

Convention entre le FODIP et Kora Finance, texte de consentement validé, identification de l'entreprise des deux
côtés, accès autorisé, environnement de recette, durée de conservation. Ces totaux ne figurent pas encore dans
l'export « Mes données ». Une sauvegarde faite avant un retrait contient encore les totaux : sa durée de
conservation doit être fixée.

## Retour arrière

La migration 039 ajoute deux tables et deux permissions. L'ancienne version fonctionne avec elle.
