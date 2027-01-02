# 61 — Sécurité, données et conformité

État au 2027-01-01, à partir du commit `a105eab`. Ce document ne vaut ni homologation, ni avis juridique, ni pentest.

## Vulnérabilités acceptées : 8 → 3

Cinq paquets Debian que rien n'utilise sont désormais **désinstallés** des images API et web. Node.js contient ses
propres versions de zlib et d'OpenSSL.

| CVE | Paquet | Gravité | État |
|---|---|---|---|
| CVE-2023-45853 | zlib1g | **CRITIQUE** | Exception retirée : paquet absent de l'image |
| CVE-2026-16742 | libsystemd0, libudev1 | HAUTE | Exception retirée : paquets absents |
| CVE-2026-91094 | dpkg | HAUTE | Exception retirée : paquet absent |
| CVE-2026-41992 | gzip | MOYENNE | Exception retirée : paquet absent |
| CVE-2026-9538 | perl | MOYENNE | Exception retirée : paquet absent |
| CVE-2026-54369 | libacl1 | HAUTE | **Acceptée jusqu'au 2027-03-31** : utilisée par les commandes de base (`ls`, `cp`) |
| CVE-2025-69720 | libtinfo6, ncurses-base | HAUTE | **Acceptée jusqu'au 2027-03-31** : utilisée par `bash`, qui lance l'API hébergée |
| CVE-2026-146838 | libc6 | HAUTE | **Acceptée jusqu'au 2027-03-31** : utilisée par Node.js lui-même |

- Aucune date n'est prolongée. Le 2027-04-01, les trois CVE restantes bloquent de nouveau la CI.
- La CI affiche maintenant les résultats supprimés par une exception (`--show-suppressed`).
- L'étape d'installation de l'image utilise encore ces paquets ; elle n'est pas livrée.
- Conséquence : on ne peut plus installer d'outil dans un conteneur en marche. Un diagnostic passe par les journaux, ou par une image construite pour cela.
- **À vérifier avant le 31 mars :** la publication éventuelle d'un correctif Debian. Le site de suivi de Debian n'était pas
  joignable depuis l'environnement de ce lot : ce contrôle est **BLOCKED**, seul le scan Trivy de la CI fait foi.

## Contrôles et preuves

| Risque | Preuve exécutée en CI |
|---|---|
| Route ouverte par oubli | `route-authorization.e2e-spec.ts` : chaque route de l'API doit être protégée ou figurer dans une liste explicite |
| Compte `SUPER_ADMIN` trop puissant | Même test : il n'écrit que des comptes et organismes, l'effacement d'un compte et les relances ; aucune donnée métier |
| Accès au dossier d'un autre (PME, agent, banque) | `pme-isolation`, `companies`, `documents`, `partner`, `cash-flow`, `data-rights` (tests d'intégration) |
| MFA, rejeu, session révoquée, compte désactivé | `mfa.service.spec`, `jwt-auth.guard.spec`, `revocation` (intégration) |
| Force brute | `postgres-throttler-storage` (intégration), `throttle-tracker.spec` |
| CSRF | `csrf.spec.ts` (Playwright) |
| Fichier falsifié ou infecté, accès après infection | `document-policy.test`, `documents.service.spec`, `document-analysis` (intégration) |
| Une seule personne propose et décide | `guarantees`, `program-proposals`, `field-visits`, `support-plans` (intégration) et contraintes SQL |
| Journal d'audit modifié | `audit` (intégration) |

**Pentest externe : BLOCKED** (DEC-007, prestataire et budget). Ces tests ne le remplacent pas.

## Données détenues et droits des personnes

| Données | Origine | Dans l'export « Mes données » |
|---|---|---|
| Compte, rôles, téléphone, notifications, accord WhatsApp | Administration, utilisateur | Oui |
| Entreprise, dirigeants (téléphone, naissance, nationalité compris) | PME | Oui |
| Dossiers, liste des pièces et leur empreinte | PME | Oui ; les fichiers ne sont pas joints |
| Financements, échéances, remboursements, garanties, suivi d'impact | FODIP, banque | Oui |
| Trésorerie : accords et totaux mensuels | PME ou source partagée | Oui ; plus aucun total partagé après un retrait |
| Accompagnement : plans, séances, mesures | FODIP | Oui, sans le nom de l'agent |
| Annuaire : publications et mises en relation | PME | Oui, sans l'identité de l'autre entreprise |
| Visites : chiffres, accords, nombre de photos | Agent | Oui, sans la note de l'agent ; photos non jointes |
| Notes internes, scores, avis du comité, journal d'audit | FODIP | Non : communication à décider (DEC-004, DEC-010) |

- L'export dit lui-même ce qui n'y figure pas. Chaque export est inscrit au journal d'audit, sans les données.
- L'effacement d'un compte supprime maintenant aussi son **numéro WhatsApp**, qui restait auparavant en base.
- L'effacement ne concerne que le compte. Les données de l'entreprise et de ses dirigeants restent, faute de durée décidée.

## Purge : prête, désactivée

`apps/api/scripts/purge-orphan-photos.js` traite les photos reçues sans rapport, que personne ne peut voir.
Par défaut, il compte et ne supprime rien. Supprimer exige **tout** ceci :

| Réglage | Sens |
|---|---|
| `--apply` | demande explicite |
| `RETENTION_PURGE_ENABLED=true` | activation |
| `RETENTION_ORPHAN_PHOTO_DAYS` | durée décidée, de 1 à 3650 jours ; aucune valeur par défaut |
| `RETENTION_DECISION_REF` | référence de la décision signée, recopiée dans le journal d'audit |

La photo d'un rapport reçu ne peut jamais être supprimée : la base le refuse. Aucune tâche planifiée n'appelle ce script.
Il n'a été exécuté que sur une base de test jetable. **Ne pas l'activer avant la signature de DEC-004 et DEC-012.**

Restent sans purge : dossiers, pièces, trésorerie, annuaire, audit, sauvegardes. Une sauvegarde faite avant un retrait
contient encore les données retirées. Un fichier envoyé au stockage juste avant une panne de la base peut y rester sans
ligne correspondante : ce cas n'est pas détecté.

## Décisions à obtenir

Les propriétaires sont **proposés**. Aucune décision n'est signée ; le registre (`docs/28`) fait foi.

| Décision | Propriétaire proposé | Éléments disponibles | Ce qu'elle bloque |
|---|---|---|---|
| DEC-001 Hébergeur et région | Direction / DSI | `docs/24`, `docs/26` | Pilote réel |
| DEC-002 Secrets et KMS | RSSI / DSI | `docs/40` | Pilote réel |
| DEC-003 RPO, RTO, PRA | Direction / exploitation | `docs/16` | Pilote réel |
| DEC-004 Conservation et purge | Juridique / DPO | ce document | Toute purge |
| DEC-005 Écarts, frais, devises | Direction financière | `docs/25`, `docs/41` | Rapprochement réel |
| DEC-006 Un ou plusieurs organismes | Direction générale | `docs/26` | Passage national |
| DEC-007 Pentest | RSSI / DSI | ce document | Pilote réel |
| DEC-008 Nom et logo FODIP | Direction générale / juridique | `docs/36`, `docs/57` | Toute communication |
| DEC-009 Garanties | Direction financière, avec le FGPE | `docs/47` | Garanties réelles |
| DEC-010 Score | Direction / comité / DPO | `docs/55` | Usage réel du score |
| DEC-011 Seuils de risque | Direction financière | `docs/48` | Alertes réelles |
| DEC-012 Textes d'accord | Juridique / DPO | `docs/50`, `docs/52`, `docs/53` | Visites, annuaire, trésorerie réels |
| DEC-013 Temps de réponse | DSI / métiers | `docs/56` | Recette de performance |

Chaque décision se consigne avec `docs/templates/DECISION-INSTITUTIONNELLE.md`.

## Retour arrière

Aucune migration. Revenir à l'image précédente suffit, mais rétablit les cinq CVE et leurs exceptions.
