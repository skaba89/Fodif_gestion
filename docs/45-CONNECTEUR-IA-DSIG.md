# Connecteur DSIG AI Gateway

## État

Connecteur interne à l'API, **désactivé par défaut**. Aucun écran ne l'utilise encore et aucun essai sur
la passerelle réelle n'a été exécuté. Il servira à l'analyse de documents (P07).

## Règles

- **Aucune décision par l'IA.** Le service rend une suggestion ou `MANUAL`, toujours avec
  `humanReviewRequired: true`.
- **Mode dégradé déterministe.** Panne, délai, quota, refus ou réponse invalide : le travail reste manuel.
- **Un seul moteur.** Aucun repli vers un autre fournisseur ; une valeur inconnue empêche le démarrage.
- **Pas d'exposition.** La clé reste côté serveur. HTTP en clair n'est accepté que vers une adresse
  privée ou locale ; les redirections sont refusées.
- **Journal sans donnée personnelle :** usage, résultat, durée et identifiant de corrélation seulement.

| Protection | Valeur |
|---|---|
| Délai total | 60 s (`AI_GATEWAY_TIMEOUT_MS`) |
| Nouvel essai | un seul, sur 429, si l'attente demandée est de 5 s au plus ; jamais sur 503 |
| Disjoncteur | 3 pannes de suite, pause de 30 s, puis un appel d'essai (par instance d'API) |
| Quota | 200 appels sur 24 h glissantes, partagé entre instances (`AI_GATEWAY_DAILY_LIMIT`) |
| Réponse | 256 Kio au plus, schéma et version vérifiés, puis contrôle déterministe de l'appelant |

Métrique : `fodip_api_ai_calls_total{purpose,outcome}`.

## Activation (non faite)

1. Faire enregistrer par l'opérateur de la passerelle le schéma et les consignes, par empreinte SHA-256.
2. Obtenir une clé FODIP dédiée avec le droit `structured`.
3. Renseigner `AI_PROVIDER=dsig`, `AI_GATEWAY_URL` et `AI_GATEWAY_KEY`, puis essayer en recette avec des
   documents synthétiques.

Retour arrière : `AI_PROVIDER=disabled` et redémarrage de l'API.
