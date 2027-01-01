# Démonstration sur données fictives

Complète `docs/23-PRESENTATION-DIRECTION-GENERALE.md` (comptes, MFA, secours) avec les modules ajoutés depuis.
Sur un poste isolé, avec Docker Desktop. Aucune donnée réelle, aucun accès extérieur.

## Démarrer

Linux, macOS ou Git Bash :

```bash
bash scripts/demo-presentation.sh --detach
```

Windows, PowerShell 5.1 :

```powershell
docker compose -f docker-compose.yml -f docker-compose.presentation.yml up --build --detach
docker compose ps
```

Ouvrir `http://localhost:3000`. Le bandeau « Données de démonstration » et la mention « pas le portail officiel du
FODIP » doivent être visibles. Sinon, ne pas présenter.

Arrêter en gardant les données : `docker compose down`. L'option `--volumes` efface la base de démonstration.

La commande PowerShell n'a pas été essayée sur un poste Windows (**NOT RUN**).

## Déroulé

L'entreprise, les montants et les décisions sont inventés.

| Étape | Rôle | Écran | Ce qu'il faut montrer |
|---|---|---|---|
| 1 | PME | `/entrepreneur` | Dépôt d'un dossier agro-industriel et de ses pièces |
| 2 | Agent | `/agent/dossiers` | Lecture assistée d'une pièce, corrigée par une personne |
| 3 | Agent | fiche du dossier | Score avec une donnée manquante : bornes, provenance |
| 4 | Comité | `/comite/dossiers` | Décision humaine et motivée, libre de suivre ou non le score |
| 5 | Direction | `/direction/garanties` | Proposition, puis engagement par une seconde personne |
| 6 | Banque | `/partenaire` | Ses seules opérations |
| 7 | Direction | `/direction/rapprochements` | Import fictif, double validation |
| 8 | Direction | `/direction/risques`, `/direction/indicateurs` | Concentration, détail d'un chiffre jusqu'à l'opération |
| 9 | Direction | `/direction/scoring` | Écarts entre groupes, stabilité |
| 10 | Auditeur | journal d'audit | Trace des étapes précédentes |

Les mêmes parcours sont exécutés par Playwright à chaque CI.

## À ne pas présenter comme opérationnel

- Assistant IA : connecteur désactivé, jamais essayé sur la passerelle réelle.
- Scans et photos : lus sur des images fabriquées seulement, jamais sur de vraies pièces.
- Liaison Kora Finance : chiffres inventés, sans connexion.
- Saisie hors ligne : essayée sur Chromium, pas sur un téléphone réel.
- Paiements : l'application les enregistre, elle n'en envoie aucun.

## En cas de panne

Sans internet, la démonstration fonctionne si les images sont déjà construites. Si un service ne démarre pas :
`docker compose logs --tail 50 api`. Ne jamais montrer un écran avec des données venant d'un autre environnement.
