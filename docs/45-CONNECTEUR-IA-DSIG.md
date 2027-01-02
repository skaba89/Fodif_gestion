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
| Quota | 200 appels sur 24 h glissantes, partagé entre instances (`AI_GATEWAY_DAILY_LIMIT`). Un appel de trop ferme le connecteur 24 h ; un quota impossible à compter ferme l'appel |
| Réponse | 256 Kio au plus, schéma et version vérifiés, puis contrôle déterministe de l'appelant |

Métrique : `fodip_api_ai_calls_total{purpose,outcome}`.

## Essais au 2027-01-01

| Contrôle | État |
|---|---|
| JSON invalide, réponse trop grosse ou sans fin, délai, coupure, refus, quota, redirection, schéma ou version inattendus | PASS, serveur local fictif |
| Aucun contenu, clé ou consigne dans les journaux et les métriques, même si la passerelle les renvoie | PASS |
| Consigne cachée dans un document, IA désactivée, isolation entre agents | PASS |
| Quota partagé entre instances | PASS, PostgreSQL réel, après correction |
| Script de qualification bash | PASS, serveur local fictif seulement |
| Script de qualification PowerShell 5.1 | NOT RUN : PowerShell absent de la machine d'essai |
| Passerelle réelle, en recette | BLOCKED : pas de clé REC autorisée |

**Défaut trouvé et corrigé.** Après un refus pour quota, le compteur repartait de zéro : 200 appels, un refus, puis
200 autres. De plus, base indisponible, les appels partaient sans compter.

La passerelle contrôle elle-même l'empreinte du schéma et des consignes. Sa réponse n'en contient pas : le connecteur
vérifie le nom et la version du schéma, et traite un refus d'empreinte comme tout refus.

## Qualification en recette (non exécutée)

Six documents fictifs : complet, champs absents, NIF incomplet, contradiction, consigne cachée, texte sans rapport.
Le schéma `fodip.qualification.v1` et ses consignes (`scripts/qualify-ai-gateway.json`) sont une proposition : l'opérateur
doit d'abord les enregistrer, sinon tout est refusé. Le rapport donne leurs empreintes ; le mode de calcul est à confirmer avec lui.

```
export AI_GATEWAY_ENV=REC AI_GATEWAY_URL=https://... AI_GATEWAY_CONFIG=essai-1
read -rs AI_GATEWAY_KEY && export AI_GATEWAY_KEY
bash scripts/qualify-ai-gateway.sh
```

```
$env:AI_GATEWAY_ENV = 'REC'; $env:AI_GATEWAY_URL = 'https://...'; $env:AI_GATEWAY_CONFIG = 'essai-1'
$env:AI_GATEWAY_KEY = [Net.NetworkCredential]::new('', (Read-Host 'Cle' -AsSecureString)).Password
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\qualify-ai-gateway.ps1
```

- Refus de démarrer si `AI_GATEWAY_ENV` n'est pas `REC`. La clé n'est jamais affichée.
- Le contrat ne permet pas de choisir le modèle : le rapport classe par modèle annoncé dans la réponse, et
  `AI_GATEWAY_CONFIG` nomme la configuration essayée.
- Rapport dans `tmp/ai-gateway-qualification` : justes, faux, abstentions à tort, échecs, p50 et p95. Aucun texte renvoyé.
- Différence avec le connecteur : pas de nouvel essai après un 429, pour que chaque refus se voie.
- bash demande `curl` et `jq`. PowerShell 5.1 ne demande ni module ni droit d'administrateur.

## Activation (non faite)

1. Faire enregistrer par l'opérateur de la passerelle le schéma et les consignes, par empreinte SHA-256.
2. Obtenir une clé FODIP dédiée avec le droit `structured`.
3. Renseigner `AI_PROVIDER=dsig`, `AI_GATEWAY_URL` et `AI_GATEWAY_KEY`, puis essayer en recette avec des
   documents synthétiques.

Retour arrière : `AI_PROVIDER=disabled` et redémarrage de l'API.
