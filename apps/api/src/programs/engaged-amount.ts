/**
 * What a programme has committed: its financings, plus its guarantees until they are released.
 * `programme` is a trusted SQL expression (a column or a parameter), never user input.
 */
export const engagedAmountSql = (programme: string): string => `(
  (SELECT COALESCE(SUM(f.montant_accorde), 0) FROM financements f
    JOIN dossiers_financement d ON d.id = f.dossier_id WHERE d.programme_id = ${programme})
  + (SELECT COALESCE(SUM(g.montant_garanti), 0) FROM garanties g
    WHERE g.programme_id = ${programme} AND g.statut IN ('ENGAGEE', 'LIBERATION_DEMANDEE')))`;
