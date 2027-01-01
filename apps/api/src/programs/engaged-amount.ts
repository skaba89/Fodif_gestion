/**
 * What a programme has committed: its financings, its guarantees until they are released, then the
 * indemnities really paid on them. Recoveries do not replenish the envelope (to confirm by the FODIP).
 * `programme` is a trusted SQL expression (a column or a parameter), never user input.
 */
export const engagedAmountSql = (programme: string): string => `(
  (SELECT COALESCE(SUM(f.montant_accorde), 0) FROM financements f
    JOIN dossiers_financement d ON d.id = f.dossier_id WHERE d.programme_id = ${programme})
  + (SELECT COALESCE(SUM(g.montant_garanti), 0) FROM garanties g
    WHERE g.programme_id = ${programme} AND g.statut IN ('ENGAGEE', 'LIBERATION_DEMANDEE'))
  + (SELECT COALESCE(SUM(o.montant), 0) FROM garantie_operations o
    JOIN garantie_appels a ON a.id = o.appel_id JOIN garanties g ON g.id = a.garantie_id
    WHERE g.programme_id = ${programme} AND g.statut = 'LIBEREE'
      AND o.type_operation = 'INDEMNISATION' AND o.statut = 'VALIDEE'))`;
