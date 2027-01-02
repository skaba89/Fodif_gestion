/** Indicators against a real PostgreSQL database: no doubled row, and every view agrees with the others. */
import { IndicatorDetailQueryDto } from '../../src/analytics/dto/indicator-query.dto';
import { buildIndicators, IndicatorCode } from '../../src/analytics/indicator-contract';
import { IndicatorsRepository } from '../../src/analytics/indicators.repository';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEligibleDossier, seedPartnerBank, seedUser } from './support/fixtures';

describe('Portfolio indicators (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let indicators: IndicatorsRepository;
  let userId: string;
  let bankId: string;
  let dossierId: string;
  const query = (values: Partial<IndicatorDetailQueryDto> = {}): IndicatorDetailQueryDto => ({ axe: 'BANQUE', indicateur: 'DECAISSE', page: 1, ...values });
  const totals = async (values: Partial<IndicatorDetailQueryDto> = {}) =>
    Object.fromEntries(buildIndicators((await indicators.overview(query(values))).totals).indicateurs.map((item) => [item.code, `${item.nombre}:${item.montant}`])) as Record<IndicatorCode, string>;
  const sql = (text: string, values: unknown[] = []) => integrationDb.pool.query(text, values);

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    indicators = new IndicatorsRepository(integrationDb.db);
  }, 120_000);
  afterAll(async () => integrationDb.stop());

  /** One loan: 2 payouts, 2 past instalments (3 payments on the first, overpaid), 1 payment without instalment. */
  beforeEach(async () => {
    await integrationDb.reset();
    userId = (await seedUser(integrationDb.pool)).id;
    bankId = (await seedPartnerBank(integrationDb.pool)).id;
    const seeded = await seedEligibleDossier(integrationDb.pool, { montantApprouve: 1000 });
    dossierId = seeded.dossierId;
    await sql(`UPDATE dossiers_financement SET date_soumission = '2026-01-10', montant_demande = 1200 WHERE id = $1`, [dossierId]);
    await sql(`UPDATE decisions_comite SET date_decision = '2026-02-10' WHERE dossier_id = $1`, [dossierId]);
    await sql(`INSERT INTO decisions_comite (dossier_id, decision, date_decision) VALUES ($1, 'REJETE', '2026-01-20')`, [dossierId]);
    const loan = (await sql(`INSERT INTO financements (numero_financement, dossier_id, entreprise_id, montant_accorde, statut, banque_partenaire_id)
      VALUES ('FIN-1', $1, $2, 1000, 'ACTIF', $3) RETURNING id`, [dossierId, seeded.entrepriseId, bankId])).rows[0].id;
    await sql(`INSERT INTO decaissements (financement_id, numero_decaissement, montant, date_prevue, date_effective, reference_bancaire, statut, created_by)
      VALUES ($1, 1, 600.10, '2026-03-01', '2026-03-01', 'D1', 'EFFECTUE', $2), ($1, 2, 300.20, '2026-04-01', '2026-04-01', 'D2', 'EFFECTUE', $2), ($1, 3, 99, '2026-05-01', NULL, NULL, 'PREVU', $2)`, [loan, userId]);
    const first = (await sql(`INSERT INTO echeances (financement_id, numero_echeance, date_echeance, capital_du, interet_du, montant_total_du)
      VALUES ($1, 1, '2026-05-01', 90, 10, 100) RETURNING id`, [loan])).rows[0].id;
    await sql(`INSERT INTO echeances (financement_id, numero_echeance, date_echeance, capital_du, interet_du, montant_total_du)
      VALUES ($1, 2, '2026-06-01', 190, 10, 200), ($1, 3, CURRENT_DATE + 30, 90, 10, 100)`, [loan]);
    await sql(`INSERT INTO remboursements (financement_id, echeance_id, montant_paye, date_paiement)
      VALUES ($1, $2, 50, '2026-05-01'), ($1, $2, 30, '2026-05-10'), ($1, $2, 40, '2026-06-10'), ($1, NULL, 15, '2026-06-11')`, [loan, first]);
  });

  it('counts each operation once and keeps only the latest committee decision', async () => {
    expect(await totals()).toEqual({
      DEMANDE: '1:1200.00', ACCORDE: '1:1000.00', REFUSE: '0:0.00', DECAISSE: '2:900.30', REMBOURSE: '4:135.00', ECHU: '2:300.00', ECHU_REGLE: '2:100.00',
      // 900.30 less the 90 of capital of the first instalment.
      EXPOSITION_PRET: '1:810.30', EXPOSITION_GARANTIE: '0:0.00',
    });
  });

  it('filters each indicator on the date of its own event, today’s exposure excepted', async () => {
    expect(await totals({ from: '2026-04-01', to: '2026-05-01' })).toMatchObject({ DEMANDE: '0:0.00', DECAISSE: '1:300.20', REMBOURSE: '1:50.00', ECHU: '1:100.00', EXPOSITION_PRET: '1:810.30' });
    expect(await totals({ banqueId: bankId })).toMatchObject({ DEMANDE: '0:0.00', DECAISSE: '2:900.30' });
    expect(await totals({ banqueId: dossierId })).toMatchObject({ DECAISSE: '0:0.00', EXPOSITION_PRET: '0:0.00' });
  });

  it.each(['REGION', 'SECTEUR', 'PROGRAMME', 'BANQUE', 'PRODUIT'] as const)('breaks down by %s to the same totals', async (axe) => {
    const { totals: sums, breakdown: rows } = await indicators.overview(query({ axe }));
    expect(sums).toHaveLength(7);
    for (const total of sums) {
      const cents = rows.filter((row) => row.indicateur === total.indicateur).reduce((sum, row) => sum + Math.round(Number(row.montant) * 100), 0);
      expect(cents).toBe(Math.round(Number(total.montant) * 100));
    }
  });

  it('gives the detail of a total, and an export with its audit trace', async () => {
    const detail = await indicators.detail(query());
    expect(detail.map((row) => [row.reference, row.date, row.montant])).toEqual([['FIN-1', '2026-04-01', '300.20'], ['FIN-1', '2026-03-01', '600.10']]);
    expect(await indicators.count(query())).toBe(2);
    expect(await indicators.detail(query({ page: 2 }))).toEqual([]);
    expect(await indicators.exportFacts(userId, query())).toEqual(detail);
    const audit = await sql(`SELECT new_values FROM audit_logs WHERE action = 'INDICATOR_EXPORTED' AND utilisateur_id = $1`, [userId]);
    expect(audit.rows).toMatchObject([{ new_values: { indicateur: 'DECAISSE', lignes: 2 } }]);
  });

  it('agrees with the transaction tables whatever the filter, and reports an application without a submission date', async () => {
    const everything = [['DECAISSE', '900.30', true], ['DEMANDE', '1200.00', true], ['ECHU', '300.00', true], ['REMBOURSE', '135.00', true]];
    const controls = async (values: Partial<IndicatorDetailQueryDto> = {}) => (await indicators.overview(query(values))).controls;
    expect((await controls()).map((row) => [row.indicateur, row.indicateurMontant, row.concordant])).toEqual(everything);
    // A period without any operation empties the totals, never the reconciliation.
    const empty = await indicators.overview(query({ from: '2010-01-01', to: '2010-01-31' }));
    expect(empty.totals.map((row) => row.indicateur)).toEqual(['EXPOSITION_PRET']);
    expect(empty.controls.map((row) => [row.indicateur, row.indicateurMontant, row.concordant])).toEqual(everything);
    await sql('UPDATE dossiers_financement SET date_soumission = NULL WHERE id = $1', [dossierId]);
    expect((await controls()).find((row) => row.indicateur === 'DEMANDE')).toMatchObject({ indicateurMontant: '0', sourceMontant: '1200.00', concordant: false });
  });
});
