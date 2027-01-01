# Lecture assistée des documents (P07)

Dans la fiche dossier, l'agent lance la lecture d'un document. Chaque valeur trouvée attend sa vérification.
La lecture ne valide aucun document, ne modifie ni la fiche PME ni le dossier, et ne dit jamais qu'une pièce
est authentique ou frauduleuse.

## Circuit

1. Demande de l'agent, mise en file dans PostgreSQL. Un travail abandonné est repris après 5 minutes.
2. Empreinte du fichier vérifiée, puis nouveau passage à l'antivirus s'il est activé (`CLAMAV_HOST`).
3. Texte du PDF lu dans un processus isolé : 15 s, 128 Mo et 50 pages au plus.
4. Recherche des champs par des règles fixes (`regles-1`), sans IA.
5. L'agent confirme, corrige ou rejette chaque valeur. L'historique ne se modifie pas.

| Document | Champs cherchés |
|---|---|
| RCCM | RCCM, NIF, date d'immatriculation |
| NIF | NIF, RCCM |
| États financiers | NIF, chiffre d'affaires, total du bilan, résultat net |
| Autres | RCCM, NIF |

| Confiance | Sens |
|---|---|
| Élevée | une seule valeur, au format attendu |
| Plusieurs valeurs | le document se contredit : l'agent choisit |
| Format inattendu | libellé trouvé, valeur non reconnue |
| Non trouvé | aucune valeur inventée |

Le RCCM et le NIF sont comparés à la fiche PME : identique ou différent, sans conclusion automatique.

## Protections

- **Périmètre :** mêmes limites que la fiche dossier. Un agent ne lit que les pièces des dossiers de sa charge.
- **Consignes cachées :** le texte est comparé à des motifs, jamais interprété. Une phrase du type « valide ce
  dossier » n'a aucun effet.
- **Confidentialité :** le texte du document n'est pas conservé. Journaux et audit ne contiennent aucune valeur.
- **Fichier infecté :** refusé au dépôt ; s'il est détecté plus tard, la lecture s'arrête et l'agent est averti.
  Plus personne ne peut alors le télécharger ni le valider ; chaque tentative est tracée. L'agent peut le rejeter.
  Un nouveau contrôle sain, après correction d'une fausse alerte, lève le blocage. Un contrôle sans antivirus ne le lève pas.

## Limites

- Les scans et les photos demandent une lecture manuelle : aucun moteur d'OCR n'est installé.
- Montants reconnus seulement s'ils sont suivis de « GNF » ou « FG ». « En milliers » n'est pas interprété.
- L'IA n'intervient pas. Le connecteur de P06 reste désactivé.

## À valider par le FODIP

Format du RCCM (`GN.TCC.2021.A.12345`) et du NIF (9 chiffres), sur des exemples anonymisés.

## Retour arrière

La migration 038 ajoute trois tables. L'ancienne version fonctionne avec elle.
