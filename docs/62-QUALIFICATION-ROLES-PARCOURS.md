# Qualification des rôles et des parcours

Date : 2027-01-01. Données fictives. Ce document complète `docs/56` ; il ne remplace pas une recette par les utilisateurs.

## Un défaut bloquant corrigé

Aucun écran ni aucune API ne permettait de désigner la banque d'un financement. Un financement créé dans l'application
ne pouvait donc jamais être rapproché. La Direction choisit maintenant la banque à la création. Le choix est facultatif,
limité aux banques actives et tracé. Il ne se modifie pas ensuite : ce besoin reste à préciser avec le FODIP.

Autre correction : le texte « Chargement de la carte » avait un contraste de 3,02 au lieu de 4,5 pendant son animation.

## Les 24 tests ignorés

Tous étaient ignorés hors de Chromium sur ordinateur, au motif que le résultat ne dépendait pas du navigateur.

| Test | Ignorés | Le motif tenait-il ? | Maintenant |
|---|---:|---|---|
| `csrf.spec.ts`, 4 tests | 16 | Non : chaque navigateur écrit lui-même l'origine et garde les cookies | Réécrits dans une vraie page, 5 tests sur 5 profils |
| `direction-missing-documents-alert.spec.ts` | 4 | En partie : même API, mais affichage non vérifié | Lancé sur les 5 profils |
| `role-page-qualification.spec.ts`, 2 tests sans session | 4 | En partie : même contrôle serveur, autre navigation | Lancés aussi sur les 2 profils mobiles |

Il ne reste aucun `test.skip`. Certains fichiers ne sont pas lancés sur tous les profils : c'est écrit dans
`playwright.config.ts`, et le rapport ne les compte pas comme ignorés.

| Parcours | Profils |
|---|---|
| Connexion, MFA, dossier complet, garanties, visites, relevés, trésorerie, lecture de pièces | Chromium ordinateur |
| Pages de chaque rôle | Chromium ordinateur ; accueil, page principale, profil et notifications sur 2 mobiles simulés |
| Largeurs d'écran 375 à 1 366 px | Chromium, Firefox, WebKit |
| Accessibilité, sécurité du navigateur, hors-ligne, composants | 5 profils |

Raison : chaque compte a droit à 5 connexions par minute. Cette protection n'est pas assouplie pour les tests.

## Ce qui est vérifié par rôle

Légende : **P** = prouvé par un test automatique ; **R** = recette utilisateur nécessaire.

| Contrôle | PME | Agent | Analyste | Comité | Direction | Auditeur | Banque | Administration |
|---|---|---|---|---|---|---|---|---|
| Connexion et bon espace | P | P | P | P | P | P | P | P |
| Toutes les pages autorisées, sans erreur API | P | P | P | P | P | P | P | P |
| WCAG 2.2 AA, contrôles automatiques | P | P | P | P | P | P | P | P |
| Panne de l'API expliquée sur chaque page | P | P | P | P | P | P | P | P |
| Portail d'un autre rôle refusé à l'écran | P | P | P | P | P | P | P | P |
| Chaque route interdite refusée par l'API | P | P | P | P | P | P | P | P |
| Parcours métier avec écriture | P | P | à faire (1) | P | P | lecture seule | P | P |
| Vrai utilisateur du métier | R | R | R | R | R | R | R | R |

(1) L'analyste peut proposer un programme. Ce parcours n'est testé à l'écran qu'avec un compte Agent, qui a les mêmes droits.

La matrice complète est dans `docs/audits/MATRICE-ROLES-ROUTES.md` : 174 routes, dont 14 publiques, et 8 rôles. Chaque refus est réellement
envoyé avec un compte du rôle, sur la vraie application et un vrai PostgreSQL. Une route ajoutée sans mise à jour
de la matrice fait échouer le test.

## Autres contrôles demandés

| Sujet | Preuve | Limite |
|---|---|---|
| Filtres | `role-page-qualification` (audit), `committee-workspace`, `executive-demo`, `shared-ui` | Pas chaque filtre de chaque liste |
| Pagination | Tests d'intégration des listes | Pas de test à l'écran sur une deuxième page |
| Export | `data-rights` (lot P04) et indicateurs | Ouverture dans Excel non testée |
| Notifications | Page de chaque rôle | Aucun envoi réel : fournisseur non configuré |
| MFA | `mfa.spec.ts` | Chromium seulement |
| Session expirée, sans session, lien direct | `login`, `direction-partenaire`, `role-page-qualification` | — |
| Listes vides | Journal d'audit | Pas chaque liste |

## Parcours complet

`complete-journey.spec.ts` suit **un seul dossier** avec sept comptes, sur la pile complète. Les écrans de chaque étape ont
leurs propres tests ; ici, ce sont les données qui sont suivies, par les mêmes routes web que l'application.

| Étape | Vérifié aussi |
|---|---|
| Dépôt et pièce | Faux PDF refusé, second dépôt refusé |
| Lecture, contrôle, score | Pas de comité sans score, pas de décision avant transmission |
| Décision humaine | Deux décisions simultanées : une seule retenue |
| Financement | Banque inconnue refusée ; garantie refusée sur un prêt direct |
| Décaissement fictif | Refusé à la personne qui l'a prévu |
| Remboursement | Trois envois, un seul enregistrement, centimes exacts |
| Relevé et rapprochement | Contrôle par la même personne refusé ; mauvais sens et double rapprochement refusés |
| Visite avec photo | Refusée sans sa photo ; envoi répété sans doublon ; comptée seulement après validation |
| Audit | Chaque acteur retrouvé ; l'auditeur ne peut rien écrire |

La garantie suit son propre dossier (`guarantees.spec.ts`), et la visite hors-ligne avec coupure réelle du réseau son propre
test (`field-visits.spec.ts`) : ce n'est donc pas un seul test pour tout.

## À faire sur de vrais appareils : NOT RUN

Aucun téléphone ni lecteur d'écran n'est disponible ici. « Pixel 7 » et « iPhone 14 » sont des simulations.

| Essai | iPhone, Safari, VoiceOver | Android, Chrome, TalkBack | Windows, NVDA |
|---|---|---|---|
| Se connecter, code MFA compris | NOT RUN | NOT RUN | NOT RUN |
| Installer l'application sur l'écran d'accueil | NOT RUN | NOT RUN | — |
| Déposer une pièce depuis l'appareil photo | NOT RUN | NOT RUN | — |
| Visite : couper le réseau, fermer, rouvrir, renvoyer | NOT RUN | NOT RUN | — |
| Lire un tableau et un message d'erreur au lecteur d'écran | NOT RUN | NOT RUN | NOT RUN |
| Remplir une demande au clavier seul | — | — | NOT RUN |
| Texte agrandi à 200 % | NOT RUN | NOT RUN | NOT RUN |

Pour chaque essai, noter : appareil, version, date, testeur, résultat, capture sans donnée réelle.

## Ticket #142

Les critères automatiques sont remplis. Le ticket **reste ouvert** : aucune personne du métier n'a validé les espaces, et
les contrôles automatiques ne suffisent pas à déclarer la conformité WCAG.
