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

Aucune commande de cette page n'a été essayée sur un poste Windows (**NOT RUN**).

## Charger le dossier fictif

À faire une fois, après le démarrage. Les mêmes commandes servent sous Windows, macOS et Linux :

```powershell
docker compose cp scripts/demo-dataset.mjs web:/tmp/demo-dataset.mjs
docker compose cp apps/api/test/fixtures/scan-net.png web:/tmp/scan-net.png
docker compose exec web node /tmp/demo-dataset.mjs
```

Le script passe par les mêmes adresses et les mêmes comptes que les écrans : les droits, les doubles contrôles et l'audit
sont donc ceux du produit. Il affiche l'adresse de chaque écran à ouvrir. Il refuse une autre machine que le poste local, ou
une plateforme sans bandeau de démonstration. Relancé, il n'ajoute rien.

| Élément | Valeur, toujours la même |
|---|---|
| Entreprise agro-industrielle | Kankan Agro Transformation SARL |
| Banque, programme | Banque Partenaire Démo SA, Programme Croissance PME |
| Prêt | 120 millions GNF demandés, 100 accordés, 60 versés, 5 remboursés |
| Garantie, sur un autre dossier | 50 % d'un prêt de 50 millions GNF, en attente d'une seconde personne |
| Relevé bancaire | une ligne rapprochée, une à rapprocher devant le public |
| Visite | 23 employés, 5 emplois créés, validée |
| Second dossier | pièce lue, valeurs à vérifier devant le public |

Les dates suivent le jour du chargement. **Ce script a besoin des PR #272 et #273 ; sans #272 il s'arrête avec un message.**

## Déroulé : 11 min 30

Mot de passe des comptes : `FodipDemo2026!`. Ouvrir un navigateur ou un profil par rôle avant de commencer.

| Étape | Durée | Compte | Écran | À montrer | À dire |
|---|---|---|---|---|---|
| 1. Enjeux et cockpit | 1 min 30 | `direction@fodip.local` | `/direction/tableau-de-bord` | Chiffres clés, leur période, les alertes | Le cockpit et les Indicateurs ont encore deux définitions de l'encours |
| 2. Dossier PME | 1 min | `qualification-pme@fodip.local` | `/entrepreneur` | Statut et prochaine action | Ce site ne remplace pas le portail officiel |
| 3. Lecture et ressaisie | 1 min 30 | `qualification-agent@fodip.local` | second dossier, « Lecture assistée » | Confirmer sans ressaisir est refusé ; retaper le RCCM, puis confirmer | Lecture de caractères (OCR), pas une IA générative |
| 4. Score et comité | 1 min 30 | Agent, puis `qualification-comite@fodip.local` | dossier du prêt, puis `/comite/dossiers?vue=HISTORIQUE` | Provenance de chaque note, décision motivée | Le comité peut ne pas suivre le score |
| 5. Garantie | 1 min 15 | `direction@fodip.local` | `/direction/garanties` | Engager la garantie proposée par une autre personne | Elle est distincte du prêt |
| 6. Banque | 1 min 15 | `qualification-partenaire@fodip.local`, puis Direction | `/partenaire`, puis `/direction/rapprochements` | Le périmètre de la banque ; rapprocher la ligne de 5 millions | Le paiement est enregistré, jamais envoyé |
| 7. Terrain, indicateurs | 1 min 15 | Direction | `/direction/visites`, `/direction/indicateurs` | Visite validée, totaux « concordants » | Pas encore essayé sur un téléphone réel |
| 8. Audit | 45 s | `qualification-auditeur@fodip.local` | dossier du prêt, puis journal | Les gestes faits depuis l'étape 3 | Aucun test d'intrusion externe à ce jour |
| 9. Limites et pilote | 1 min 30 | — | `docs/demo/presentation.pptx`, pages 5 à 10 | Ce qui n'est pas prêt, pilote, lots, atelier | Aucun gain promis, devis après l'atelier |

Les neuf étapes et leurs gestes ont été rejoués par un navigateur automatisé, sur une base neuve, sans erreur serveur. La
durée de 11 min 30 est prévue, pas mesurée : **répétition par une personne NOT RUN**.

## Sans application : maquette et présentation

- `docs/demo/maquette.html` : les neuf étapes à cliquer, hors connexion, dans un seul fichier.
- `docs/demo/presentation.pptx` : dix pages pour la Direction, avec notes.

Les captures viennent de l'application. « Données fictives » est écrit sur chaque écran et le logo du FODIP n'y figure pas.

## Avant de présenter

- [ ] La CI du commit présenté est entièrement verte.
- [ ] Bandeau « Données de démonstration », identité DSIG et mention « pas le portail officiel » visibles.
- [ ] `docker compose ps` : tous les services sont `healthy`.
- [ ] Le script du dossier fictif a affiché ses sept adresses.
- [ ] Une personne a répété les neuf étapes sur ce poste, montre en main.
- [ ] Maquette et présentation copiées sur le poste, en secours.
- [ ] Images déjà construites, essai fait sans internet.
- [ ] Aucun autre environnement ni vrai fichier ouvert sur le poste.
- [ ] Nom du produit annoncé comme une proposition (DEC-008).

## À ne pas présenter comme opérationnel

- Assistant IA : connecteur désactivé, jamais essayé sur la passerelle réelle.
- Lecture des pièces : essayée sur des images fabriquées seulement, jamais sur de vraies pièces.
- Liaison Kora Finance : chiffres inventés, sans connexion.
- Saisie hors ligne : essayée sur Chromium, pas sur un téléphone réel.
- Paiements : l'application les enregistre, elle n'en envoie aucun.

## En cas de panne

Sans internet, la démonstration fonctionne si les images sont déjà construites. Si un service ne démarre pas :
`docker compose logs --tail 50 api`, puis continuer avec la maquette. Ne jamais montrer un écran avec des données venant d'un autre environnement.
