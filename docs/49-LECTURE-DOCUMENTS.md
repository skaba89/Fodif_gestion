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
4. Recherche des champs par des règles fixes (`regles-2+ocr-1`), sans IA.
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

## Mesure du 2027-01-01

Le banc passe par le code de production compilé, un document à la fois. Mêmes options, mêmes images et mêmes valeurs
lues (vérifié sur deux passages) ; les durées varient. Python 3 avec Pillow fabrique les images : rien n'est ajouté à l'application.

```
pnpm --filter @fodip/api build
node scripts/ocr-bench.mjs --seed 2027 --variants 2 --out tmp/ocr-bench
```

84 documents fictifs : 18 PDF avec texte, 66 images. Résultats complets dans `ocr-bench.json` et `ocr-bench.md`.

| Source | Valeurs présentes | Proposées | Précision | Rappel | Abstention | Fausses mais bien formées |
|---|---:|---:|---:|---:|---:|---:|
| PDF avec texte | 34 | 33 | 100 % | 97,1 % | 38,9 % | 0 |
| Scans et photos | 178 | 123 | 100 % | 69,1 % | 37,9 % | 0 |

Rappel : valeurs justes sur valeurs présentes. Abstention : champs sans valeur proposée, y compris ceux qui sont
réellement absents du document. Couverture et rappel sont égaux ici, car aucune valeur proposée n'est fausse.

| Champ, sur scan ou photo | Présentes | Proposées et justes | Rappel | Abstention |
|---|---:|---:|---:|---:|
| RCCM | 42 | 30 | 71,4 % | 31,8 % |
| NIF | 59 | 42 | 71,2 % | 36,4 % |
| Date d'immatriculation | 18 | 12 | 66,7 % | 45,5 % |
| Chiffre d'affaires | 19 | 12 | 63,2 % | 45,5 % |
| Total du bilan | 19 | 12 | 63,2 % | 45,5 % |
| Résultat net | 21 | 15 | 71,4 % | 31,8 % |

| État de l'image (6 documents chacun) | Rappel |
|---|---:|
| Scan net, scan dans un PDF, photo bien éclairée, flou léger, rotation de 2° au plus | 100 % |
| Compression JPEG forte | 94,4 % |
| Champs absents | 100 % |
| Format inattendu | 62,5 % |
| Rotation de 8 à 15° | 16,7 % |
| Flou fort, photo avec ombre | 0 % : lecture manuelle |

| Coût par document | p50 | p95 | Processeur p50 | Processeur p95 |
|---|---:|---:|---:|---:|
| PDF avec texte | 194 ms | 256 ms | 225 ms | 281 ms |
| Scan ou photo | 869 ms | 2 966 ms | 1 336 ms | 3 715 ms |

Mémoire du processus : 75 Mio au départ, 246 Mio au pic. Durée totale : 80 s, sur 4 cœurs partagés avec d'autres
travaux (Xeon 2,8 GHz, Node 24). Les durées sont donc plutôt pessimistes.

**Défaut trouvé et corrigé.** « Total du bilan (en millions) : 1 250 GNF » était lu 1 250 GNF, en confiance élevée
sur un PDF. Avant correction, le banc (version à 78 documents) relevait 3 valeurs fausses bien formées, toutes de ce
type, dont 2 non signalées. Le prix de la correction : les autres montants du même document sont à saisir.

**Ce que ces chiffres ne disent pas.** Zéro erreur sur 123 valeurs n'est pas zéro risque : un taux réel de 2 % donnerait
souvent le même résultat, et un petit scan des tests donne bien un montant faux. La ressaisie reste obligatoire.

| Contrôle | État |
|---|---|
| Mesure sur corpus synthétique | PASS |
| Mesure sur pièces anonymisées du FODIP | NOT RUN : aucune pièce fournie |
| Seuils de 85 % et 92 % | inchangés |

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
- Montants reconnus seulement s'ils sont suivis de « GNF » ou « FG ». Si le document indique « en milliers » ou
  « en millions », où que ce soit, aucun de ses montants n'est proposé.
- Ombre marquée sur une photo : lecture manuelle (voir la mesure).
- L'IA n'intervient pas. Le connecteur de P06 reste désactivé.

## À valider par le FODIP

Format du RCCM (`GN.TCC.2021.A.12345`) et du NIF (9 chiffres), sur des exemples anonymisés.

## Retour arrière

La migration 038 ajoute trois tables, la 046 une colonne avec une valeur par défaut. L'ancienne version fonctionne avec elles.
