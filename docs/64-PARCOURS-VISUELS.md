# Écrans, indicateurs et identité neutre

## Ce qui change

| Avant | Maintenant |
|---|---|
| Une panne affichait « 0 dossier » (Agent, Comité, Administration, Auditeur, financements de la Banque) | « Chargement… », puis « Donnée indisponible » avec le message d'erreur |
| « Données réelles », « Source vérifiée » affichés aussi en démonstration | Mentions retirées ou remplacées par la source exacte |
| « Tendance non disponible » sur des cartes qui n'en ont jamais | N'apparaît que si une tendance est demandée |
| La période du cockpit ne disait pas à quelle date elle s'applique | Écrit sous chaque chiffre ; l'export CSV contient la période et la date de calcul |
| Les écarts entre Cockpit et Indicateurs n'étaient écrits que dans `docs/51` | Expliqués dans le cockpit, avec un lien vers le détail |
| Ouvrir un dossier côté Agent téléchargeait chaque pièce affichée et inscrivait dans l'audit un téléchargement que personne n'avait demandé | La pièce n'est téléchargée qu'au clic |
| Changer deux filtres très vite pouvait faire disparaître le cockpit | La réponse abandonnée est ignorée |
| Changer de page très vite pouvait renvoyer à l'accueil public | La personne reste dans son espace |
| Le bandeau de démonstration couvrait la barre de recherche | Il a sa propre bande |
| Les grands montants et leur unité étaient coupés vers 1 100 pixels de large | Ils rétrécissent avec la carte |

Aucun calcul n'a changé. Les deux définitions de l'encours et du taux de remboursement existent toujours : en choisir une
revient au FODIP.

## Identité DSIG neutre

L'usage du logo FODIP n'est pas approuvé (DEC-008). `BRAND_MODE=dsig` le remplace par celui de DSIG Consulting, avec sa
palette violette, sans reconstruire l'image. `docker-compose.presentation.yml` l'active ; ailleurs rien ne change.

Limite : ce mode retire le logo et le nom placé à côté. Le mot FODIP reste dans les textes, le titre de l'onglet et les
icônes de l'application installée. La mention « Ce site n'est pas le portail officiel du FODIP » reste affichée.

## Matrice

Captures sur données fictives, en identité neutre : `docs/audits/captures-ux/`.

| Espace | Ordinateur | Mobile simulé | Panne | Permissions |
|---|---|---|---|---|
| PME | oui | oui | message | menus et routes du rôle |
| Agent | oui | oui | chiffres indisponibles | idem |
| Comité | oui | oui | chiffres indisponibles | idem |
| Direction : cockpit, risques, garanties, visites | oui | oui | message | idem |
| Banque | oui | oui | chiffres indisponibles | ses seules opérations |
| Audit | oui | oui | chiffres indisponibles | lecture seule |
| Administration | oui | oui | chiffres indisponibles | idem |

Les droits eux-mêmes sont testés route par route dans la PR P05.

## Contrôles

`e2e/ux-contract.spec.ts` : aucun zéro en cas de panne, période et écarts du cockpit, bandeau, montants entiers à 1 366,
1 100 et 390 pixels. `e2e/brand-identity.spec.ts` : logo FODIP absent en mode neutre, contrastes en clair et en sombre,
identité inchangée par défaut.

Les captures sont relues par une personne ; il n'y a pas de comparaison automatique au pixel, car les dates et les
données varient. **NOT RUN** : téléphone réel, lecteur d'écran réel, réseau mobile guinéen.

## Revenir en arrière

Retirer `BRAND_MODE` rend l'identité d'origine. Le reste s'annule avec la PR : ni migration, ni changement d'API.

Les traces `DOCUMENT_DOWNLOAD_AGENT` écrites avant ce correctif peuvent donc être de faux téléchargements. Elles ne sont pas
effacées : le journal d'audit ne se modifie pas.
