# Visites de terrain (P11)

## Parcours

1. La Direction planifie une visite : financement actif, agent, date, objet (`/direction/visites`).
2. L'agent saisit son rapport sur `/saisie-terrain`, avec ou sans connexion, puis le transmet.
3. La Direction valide, renvoie avec un motif, ou annule. L'agent ne décide jamais de son propre rapport.
4. Seule la validation crée le suivi d'impact (`suivis_impact`). Un suivi existant pour la même période n'est jamais remplacé.

Chaque chiffre porte une période et une preuve : déclaration, document consulté ou constat. L'accord de
l'entreprise est obligatoire pour chaque rapport. Les rapports ne sont ni modifiés ni effacés.

## Photos

- Trois photos au plus par rapport, avec un accord distinct de l'entreprise. Consigne : ni visage, ni document personnel.
- Le téléphone réduit l'image à 1 600 pixels et la redessine : position GPS, date et modèle disparaissent. Le serveur
  retire à son tour toute métadonnée avant l'enregistrement.
- Hors ligne, la photo est chiffrée avec le brouillon. Le rapport n'est accepté que si toutes ses photos sont arrivées.
- Seule la Direction peut les voir ; chaque consultation est inscrite au journal. L'Analyste et l'Auditeur voient leur nombre.
- Une photo liée à un rapport ne se modifie pas. Celles d'un envoi abandonné sont supprimées au rapport suivant.

## Hors ligne

| Risque | Réponse |
|---|---|
| Appareil perdu | Brouillons chiffrés (AES-256-GCM). Clé dérivée du code de l'agent (PBKDF2, 600 000 tours), jamais enregistrée |
| Brouillon oublié | Effacé à l'ouverture suivante de la page, 7 jours après le dernier enregistrement |
| Changement de compte | Effacement à la déconnexion, après avertissement ; brouillons d'un autre agent effacés à l'ouverture |
| Double envoi | Clé unique par rapport : un seul enregistrement |
| Deux appareils | Conflit affiché avec les deux versions ; l'agent choisit, l'historique garde les deux |

Le service worker ne garde que la page vide et ses scripts, jamais une réponse de l'API.

## Limites

- Un code faible peut être deviné sur un appareil volé. Le verrouillage et l'effacement à distance du téléphone restent nécessaires.
- L'identifiant de la visite, celui de l'agent et la date d'expiration restent lisibles sur l'appareil.
- La page doit avoir été ouverte une fois avec du réseau. Une visite planifiée ensuite n'apparaît qu'au retour de la connexion.
- Le parcours avec coupure est testé sur Chromium, pas sur un téléphone réel (**NOT RUN**).
- Indicateurs verts : non livrés. Leur liste doit être fixée par le FODIP.
- L'application ne détecte pas les visages. L'original peut rester dans la galerie du téléphone : elle ne peut pas l'effacer.
- Une photo ne prouve ni le lieu ni la date, puisque ces informations sont retirées.
- Si un envoi est abandonné sans rapport ensuite, sa photo reste stockée, invisible. Une purge existe, désactivée jusqu'à la décision sur sa durée (`docs/61`).
- Le texte d'accord de l'entreprise, la durée de conservation et les preuves acceptées sont à valider par le FODIP.

## Retour arrière

La migration 041 ajoute deux tables et un droit, la 047 une table et deux colonnes avec valeur par défaut.
L'ancienne version fonctionne avec elles.
