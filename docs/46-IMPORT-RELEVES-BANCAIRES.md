# Import des relevés bancaires (P08)

## Parcours

1. Un acteur Direction choisit la banque et importe un fichier CSV.
2. Le serveur contrôle toutes les lignes. Une seule erreur refuse le fichier entier, avec le numéro de ligne.
3. Un **second** acteur Direction ouvre l'import, puis l'intègre ou le rejette avec un motif.
4. Les mouvements intégrés rejoignent la file de contrôle existante. **Rien n'est rapproché automatiquement.**

`ANALYSTE` et `AUDITEUR` consultent les imports sans pouvoir agir.

## Format `FODIP-CSV-V1`

UTF-8, séparateur `;`, 500 mouvements et 80 000 caractères au plus.

```
reference;date_operation;date_valeur;sens;montant;libelle
VIR-0001;2026-12-01;2026-12-02;DEBIT;1500000,50;Libellé facultatif
```

Dates `AAAA-MM-JJ` ; sens `DEBIT` ou `CREDIT` ; montant en GNF sans séparateur de milliers, 2 décimales au
plus. Le format est enregistré avec chaque import : une autre disposition portera un autre nom.

**Accepté :** marque BOM en tête, fins de ligne Windows, libellé entre guillemets.

**Refusé, fichier entier :** colonne absente, en plus ou déplacée ; encodage Latin-1 ou Windows-1252 (« caractères
illisibles ») ; espace, séparateur de milliers ou devise dans un montant ; référence ou libellé commençant par `=`
ou `@` (formule de tableur).

## Garanties

- Montants exacts, jamais convertis en nombre flottant.
- Même fichier refusé deux fois pour une banque (empreinte SHA-256), sauf après un rejet.
- Référence déjà connue : ignorée si date, sens et montant sont identiques ; sinon tout l'import est refusé.
- Deux relevés qui se recouvrent, intégrés au même moment, ne créent ni doublon ni blocage.
- Double validation, contenu figé et décision définitive imposés aussi par PostgreSQL.
- Import, intégration et rejet tracés dans le journal d'audit.

## Limites

- Les formats propres à UBA, Ecobank ou une autre banque ne sont pas traités : il faut des exemples anonymisés.
- Le format n'a pas de colonne devise : tout montant est lu en GNF. Le second acteur doit vérifier que le relevé est
  bien celui d'un compte en GNF.
- Le même relevé réenregistré autrement (BOM, fins de ligne) a une autre empreinte. Il est accepté, mais ses
  références déjà connues sont ignorées : aucun mouvement n'est créé en double.
- Un libellé commençant par `+` ou `-` est conservé. Un futur export CSV des mouvements devra neutraliser ses cellules.
- Frais, écarts et regroupements 1:n ou n:1 restent refusés tant que le FODIP n'a pas validé la règle comptable.
- La saisie manuelle d'un mouvement et le rapprochement exact restent faits par une seule personne, comme avant.

## Preuves au 2027-01-01

Tous les relevés utilisés sont fabriqués. **Aucun fichier d'une vraie banque n'a été lu.**

| Cas | Preuve | État |
|---|---|---|
| BOM, CRLF, guillemets, montants exacts | `statement-csv.spec.ts` | PASS, simulé |
| Latin-1, Windows-1252, UTF-16 refusés | `statement-csv.spec.ts` ; Latin-1 aussi à l'écran | PASS, simulé |
| Colonnes absentes, en plus, déplacées ; devise ; milliers ; formules | `statement-csv.spec.ts` | PASS, simulé |
| Même fichier, autre présentation, références connues ou différentes | `statement-imports.integration-spec.ts` | PASS, simulé |
| Même personne refusée, deux contrôles ou deux relevés simultanés | `statement-imports.integration-spec.ts` | PASS, simulé |
| Écart d'un centime, frais, regroupement, partage : refusés (DEC-005) | `bank-reconciliations.integration-spec.ts` | PASS, simulé |
| Parcours à l'écran, sur Chromium | `bank-statement-import.spec.ts` | PASS, simulé |
| Autres navigateurs, téléphone réel | — | NOT RUN |
| Relevé réel ou anonymisé d'une banque | Exemples et convention à fournir | BLOCKED |
| Règle pour frais, écarts, devises et regroupements | DEC-005 | BLOCKED |

Les tests d'intégration utilisent un vrai PostgreSQL ; seules les données sont fabriquées.

## Retour arrière

La migration 034 ajoute une table et ne modifie aucune donnée. L'ancienne version de l'application fonctionne
avec elle ; les mouvements déjà intégrés restent valides.
