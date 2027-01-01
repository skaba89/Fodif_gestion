# Trésorerie mensuelle et partage Kora Finance (P09)

Une PME peut fournir ses totaux mensuels de trésorerie, à la main ou par partage. C'est facultatif : leur
absence n'entraîne aucun refus, et ils n'alimentent ni le score ni une décision.

**Connexion réelle : BLOCKED. Aucun lien réel avec Kora Finance n'existe.** Le seul connecteur est fictif (`KORA_CONNECTOR=synthetic`) ; ses
chiffres sont inventés et marqués « données fictives ». Par défaut, le partage est désactivé. À l'écran, ces lignes
ont un fond coloré et un avertissement ; la saisie de la PME n'en a pas.

## Contrat, version 1

**À faire valider par le FODIP et Kora Finance.** C'est une proposition du FODIP, pas une interface Kora existante.

| Champ | Règle |
|---|---|
| `version`, `devise` | `1`, `GNF` |
| `entreprise` | celle qui a consenti, sinon tout est refusé |
| `arreteAt` | date et heure UTC, `2026-12-31T00:00:00Z` ; jamais future |
| `mois[]` | 12 au plus : `mois`, `soldeDebut`, `encaissements`, `decaissements`, `soldeFin`, `complet` |

- Montants en chaînes décimales exactes. Début + encaissements − décaissements = fin, au centime.
- Le solde de fin d'un mois doit être le solde de début du suivant.
- Un mois ne peut pas être postérieur à l'arrêté. Il n'est complet que si l'arrêté atteint son dernier jour.
- Mois dans le désordre : acceptés et triés. Mois absent ou liste vide : acceptés. Mois en double : réponse refusée.
- Une réponse rejouée ne change rien. Une réponse plus ancienne ne remplace pas des chiffres plus récents.
- Toute autre version est refusée. Un changement de champ ou de règle demande une version 2.
- Un champ en plus (opération, client, compte) fait refuser toute la réponse.

## Consentement

- Donné par la PME, avec la version du texte affiché. Un seul partage actif par entreprise.
- **Retrait :** les totaux reçus sont supprimés aussitôt ; les dates d'accord et de retrait restent comme preuve.
- Un retrait pendant une lecture empêche l'enregistrement.
- L'audit ne contient aucun montant.

Seul l'agent dont la charge contient un dossier de l'entreprise peut lire ses totaux.

## Panne ou incohérence

Rien n'est enregistré et les mois précédents restent, avec leur date d'arrêté. Délai maximal : 10 s. La saisie
manuelle reste toujours possible. Une erreur du connecteur n'est ni affichée ni journalisée en détail.

Un jeton expiré est traité comme une panne : le connecteur ne sait signaler qu'un échec. Les distinguer demande de
connaître les codes d'erreur de Kora Finance.

## Ce qui manque pour lever le blocage

Aucun adaptateur réel n'est écrit tant que ces points ne sont pas fournis.

| À obtenir | De qui |
|---|---|
| Convention signée | FODIP et Kora Finance |
| Accord écrit sur le contrat version 1, ou ses corrections | Kora Finance |
| Documentation de l'interface : adresse, erreurs, limites d'appels, délai | Kora Finance |
| Accès en lecture limité aux totaux mensuels, durée et renouvellement du jeton | Kora Finance |
| Moyen sûr de relier une entreprise du FODIP à son compte Kora | FODIP et Kora Finance |
| Retrait de l'accord : Kora doit-il en être informé, et comment ? | FODIP et Kora Finance |
| Environnement de recette avec des entreprises fictives | Kora Finance |
| Texte de consentement et durée de conservation, sauvegardes comprises | FODIP, juridique et protection des données |

Côté application, il faudra alors : un adaptateur, une nouvelle valeur de source en base (donc une migration) et des
essais sur la recette. Une sauvegarde faite avant un retrait contient encore les totaux. Ces totaux ne figurent pas
encore dans l'export « Mes données ».

## Preuves au 2027-01-01

| Cas | Preuve | État |
|---|---|---|
| Champ en plus ou absent, type faux, version, devise, montant en nombre, dates, mois | `cash-flow-contract.spec.ts` | PASS, simulé |
| Jeton expiré, panne, délai de 10 s, réponse tardive | `cash-flow.service.spec.ts` | PASS, simulé |
| Retrait pendant une lecture, nouvel accord entre-temps, rejeu, réponse ancienne | `cash-flow.integration-spec.ts` | PASS, simulé |
| Réponse pour une autre entreprise, PME isolée, agent hors charge | les deux fichiers ci-dessus | PASS, simulé |
| Audit sans montant | `cash-flow.integration-spec.ts` | PASS, simulé |
| Saisie, accord, lecture, retrait et distinction à l'écran, sur Chromium | `cash-flow.spec.ts` | PASS, simulé |
| Autres navigateurs, téléphone réel | — | NOT RUN |
| Lecture chez Kora Finance, même en recette | Voir la liste ci-dessus | BLOCKED |

**Aucune preuve réelle n'existe.** PostgreSQL est réel dans les tests d'intégration ; les chiffres et le connecteur sont
fabriqués.

## Retour arrière

La migration 039 ajoute deux tables et deux permissions. L'ancienne version fonctionne avec elle.
