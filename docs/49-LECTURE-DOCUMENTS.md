# Lecture assistée des documents (P07)

Dans la fiche dossier, l'agent lance la lecture d'un document. Chaque valeur trouvée attend sa vérification.
La lecture ne valide aucun document, ne modifie ni la fiche PME ni le dossier, et ne dit jamais qu'une pièce
est authentique ou frauduleuse.

## Circuit

1. Demande de l'agent, mise en file dans PostgreSQL. Un travail abandonné est repris après 5 minutes.
2. Empreinte du fichier vérifiée, puis nouveau passage à l'antivirus s'il est activé (`CLAMAV_HOST`).
3. Texte du PDF lu dans un fil d'exécution isolé : 15 s et 50 pages au plus.
   Une page sans texte, une photo ou une image passe par la reconnaissance de caractères (OCR), sur le serveur,
   sans envoi à l'extérieur : 60 s, 10 pages scannées et 25 millions de pixels par image au plus.
4. Recherche des champs par des règles fixes (`regles-1+ocr-1`), sans IA.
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
| Lu sur un scan | l'agent ressaisit la valeur pour la confirmer |
| Lecture incertaine | même règle ; chiffres douteux ou plusieurs valeurs |

Le RCCM et le NIF sont comparés à la fiche PME : identique ou différent, sans conclusion automatique.

## Scans et photos

Moteur : Tesseract 7 (WebAssembly), modèle français, licences Apache-2.0 et MIT. Il peut se tromper d'un chiffre en
gardant un format correct. Essai sur 108 images fictives dégradées : police, taille, flou, inclinaison, compression.

| Sur les 66 images dont la page atteint 85 % de confiance | Valeurs justes | Valeurs fausses mais bien formées |
|---|---:|---:|
| Toutes | 364 | 16 |
| Chiffres à 92 % ou plus | 221 | 0 |

Trois règles en découlent :

- page sous 85 % : aucune valeur n'est proposée, la lecture est manuelle ;
- chiffre sous 92 % : valeur signalée « lecture incertaine » ;
- dans tous les cas, une valeur de scan n'est jamais « élevée », et le serveur refuse sa confirmation si l'agent ne
  ressaisit pas la même valeur depuis le document.

Ces essais n'utilisent que des images fabriquées. Ils ne mesurent pas la qualité sur de vraies pièces.

## Protections

- **Périmètre :** mêmes limites que la fiche dossier. Un agent ne lit que les pièces des dossiers de sa charge.
- **Consignes cachées :** le texte est comparé à des motifs, jamais interprété. Une phrase du type « valide ce
  dossier » n'a aucun effet.
- **Confidentialité :** le texte du document n'est pas conservé. Journaux et audit ne contiennent aucune valeur.
- **Fichier infecté :** refusé au dépôt ; s'il est détecté plus tard, la lecture s'arrête et l'agent est averti.
  Plus personne ne peut alors le télécharger ni le valider ; chaque tentative est tracée. L'agent peut le rejeter.
  Un nouveau contrôle sain, après correction d'une fausse alerte, lève le blocage. Un contrôle sans antivirus ne le lève pas.

## Limites

- Écriture manuscrite, tampons, photo tournée sans indication d'orientation ou page très penchée : lecture manuelle.
- Un seul document est lu à la fois par instance de l'API. L'OCR occupe un cœur pendant la lecture.
- Les seuils de 85 % et 92 % sont à vérifier sur des pièces anonymisées fournies par le FODIP.
- Montants reconnus seulement s'ils sont suivis de « GNF » ou « FG ». « En milliers » n'est pas interprété.
- L'IA n'intervient pas. Le connecteur de P06 reste désactivé.

## À valider par le FODIP

Format du RCCM (`GN.TCC.2021.A.12345`) et du NIF (9 chiffres), sur des exemples anonymisés.

## Retour arrière

La migration 038 ajoute trois tables, la 046 une colonne avec une valeur par défaut. L'ancienne version fonctionne avec elles.
