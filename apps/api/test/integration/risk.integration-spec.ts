/** Portfolio exposure, thresholds and snapshots against a real PostgreSQL database. */
import { ConflictException } from '@nestjs/common';
import { RiskRepository } from '../../src/risk/risk.repository';
import { seedEligibleDossier, seedPartnerBank, seedUser } from './support/fixtures';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';

describe('Portfolio risk (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let risk: RiskRepository;
  let maker: string;
  let checker: string;
  let bankId: string;

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    risk = new RiskRepository(integrationDb.db);
  }, 120_000);

  afterAll(async () => integrationDb.stop());

  beforeEach(async () => {
    await integrationDb.reset();
    maker = (await seedUser(integrationDb.pool)).id;
    checker = (await seedUser(integrationDb.pool)).id;
    bankId = (await seedPartnerBank(integrationDb.pool)).id;
  });

  /** 1 000 disbursed (+ 500 only planned), one instalment of 200 capital + 20 interest due 40 days ago. */
  async function loan(paid: number | null) {
    const { dossierId, entrepriseId } = await seedEligibleDossier(integrationDb.pool, { montantApprouve: 1500 });
    const id = (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO financements (numero_financement, dossier_id, entreprise_id, montant_accorde, statut, banque_partenaire_id)
       VALUES ('FIN-' || gen_random_uuid(), $1, $2, 1500, 'ACTIF', $3) RETURNING id`, [dossierId, entrepriseId, bankId])).rows[0].id;
    await integrationDb.pool.query(
      `INSERT INTO decaissements (financement_id, numero_decaissement, montant, date_prevue, date_effective, reference_bancaire, statut, created_by)
       VALUES ($1, 1, 1000, CURRENT_DATE - 90, CURRENT_DATE - 90, 'D1', 'EFFECTUE', $2), ($1, 2, 500, CURRENT_DATE, NULL, NULL, 'PREVU', $2)`, [id, maker]);
    const echeance = (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO echeances (financement_id, numero_echeance, date_echeance, capital_du, interet_du, montant_total_du)
       VALUES ($1, 1, CURRENT_DATE - 40, 200, 20, 220) RETURNING id`, [id])).rows[0].id;
    if (paid !== null) {
      await integrationDb.pool.query(
        `INSERT INTO remboursements (financement_id, echeance_id, montant_paye, date_paiement) VALUES ($1, $2, $3, CURRENT_DATE)`, [id, echeance, paid]);
    }
    return { id, dossierId, entrepriseId };
  }

  it.each([
    [null, '1000.00', '220.00', 40], [20, '1000.00', '200.00', 40], [120.5, '899.50', '99.50', 40], [220, '800.00', '0', 0],
  ])('counts a payment of %s on interest first, then capital', async (paid, exposition, retard, jours) => {
    await loan(paid);
    const row = (await integrationDb.pool.query('SELECT exposition, retard, jours_retard::INT AS jours FROM analytics.vw_risk_exposure')).rows[0];
    expect([Number(row.exposition), Number(row.retard), row.jours]).toEqual([Number(exposition), Number(retard), jours]);
    const report = await risk.report();
    expect(report.expositionTotale).toBe(exposition);
    expect(report.retards.find((age) => age.tranche === (jours ? '31_90' : 'A_JOUR'))?.nombre).toBe(1);
  });

  it('shows payments that no instalment explains without deducting them', async () => {
    const { id } = await loan(null);
    await integrationDb.pool.query(`INSERT INTO remboursements (financement_id, montant_paye, date_paiement) VALUES ($1, 500, CURRENT_DATE)`, [id]);
    expect((await risk.report()).expositionTotale).toBe('1000.00');
    expect(await risk.unallocatedPayments()).toBe(1);
  });

  it('follows a guarantee: proposed, engaged, then indemnities not yet recovered', async () => {
    const { dossierId, entrepriseId } = await seedEligibleDossier(integrationDb.pool);
    const programme = (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO programmes_fodip (code, nom, type_produit) VALUES ('GAR-RISQUE', 'Garantie', 'GARANTIE') RETURNING id`)).rows[0].id;
    const id = (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO garanties (numero_garantie, dossier_id, programme_id, entreprise_id, partenaire_bancaire_id, montant_pret, quotite_pct,
         montant_garanti, source_reference, date_effet, date_echeance, proposee_par)
       VALUES ('G1', $1, $2, $3, $4, 1000, 50, 500, 'Synthétique', '2026-01-01', '2030-01-01', $5) RETURNING id`,
      [dossierId, programme, entrepriseId, bankId, maker])).rows[0].id;
    expect((await risk.report()).expositionGaranties).toBe('0.00');
    await integrationDb.pool.query(`UPDATE garanties SET statut = 'ENGAGEE', decidee_par = $2, decidee_at = NOW(), motif_decision = 'Accord' WHERE id = $1`, [id, checker]);
    expect((await risk.report()).expositionGaranties).toBe('500.00');

    const claim = (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO garantie_appels (garantie_id, reference_banque, date_defaut, montant_reclame, motif, declare_par, statut, montant_accepte, decide_par, decide_at, motif_decision)
       VALUES ($1, 'A1', '2026-06-01', 300, 'Défaut', $2, 'ACCEPTE', 300, $3, NOW(), 'Accord') RETURNING id`, [id, maker, checker])).rows[0].id;
    await integrationDb.pool.query(
      `INSERT INTO garantie_operations (appel_id, type_operation, montant, date_operation, reference, statut, saisie_par, controle_par, controle_at)
       VALUES ($1, 'INDEMNISATION', 300, '2026-07-01', 'I1', 'VALIDEE', $2, $3, NOW()), ($1, 'RECOUVREMENT', 100, '2026-08-01', 'R1', 'VALIDEE', $2, $3, NOW())`, [claim, maker, checker]);
    expect((await risk.report()).expositionGaranties).toBe('400.00');
    await integrationDb.pool.query(`UPDATE garanties SET statut = 'LIBERATION_DEMANDEE', liberation_demandee_par = $2, liberation_motif = 'Soldé' WHERE id = $1`, [id, maker]);
    await integrationDb.pool.query(`UPDATE garanties SET statut = 'LIBEREE', liberee_par = $2, liberee_at = NOW() WHERE id = $1`, [id, checker]);
    expect((await risk.report()).expositionGaranties).toBe('200.00');
  });

  it('applies a threshold only after a second person, and replaces the previous one', async () => {
    await loan(null);
    const propose = async (seuilPct: number) => {
      await risk.proposeThreshold(maker, { indicateur: 'BANQUE', seuilPct, sourceReference: `Décision ${seuilPct}` });
      return (await risk.thresholds()).find((item) => item.statut === 'PROPOSE')!.id;
    };
    const first = await propose(50);
    expect((await risk.report()).alertes).toEqual([]);
    await expect(risk.decideThreshold(maker, first, true)).rejects.toBeInstanceOf(ConflictException);
    await risk.decideThreshold(checker, first, true);
    expect((await risk.report()).alertes).toMatchObject([{ indicateur: 'BANQUE', partPct: '100.00', seuilPct: '50.00' }]);

    const second = await propose(100);
    const decisions = await Promise.allSettled([risk.decideThreshold(checker, second, true), risk.decideThreshold(checker, second, true)]);
    expect(decisions.filter((decision) => decision.status === 'fulfilled')).toHaveLength(1);
    expect((await risk.report()).alertes).toEqual([]);
    expect((await risk.thresholds()).map((item) => item.seuilPct)).toEqual(['100.00']);
  });

  it('keeps a snapshot unchanged while the portfolio moves', async () => {
    const { id } = await loan(null);
    await risk.createSnapshot(maker);
    await integrationDb.pool.query(`UPDATE decaissements SET statut = 'ANNULE' WHERE financement_id = $1`, [id]);
    const [snapshot] = await risk.snapshots();
    expect(snapshot.expositionTotale).toBe('1000.00');
    expect((await risk.snapshot(snapshot.id)).contenu.expositionTotale).toBe('1000.00');
    await expect(integrationDb.pool.query('UPDATE risque_instantanes SET exposition_totale = 0')).rejects.toMatchObject({ code: '23514' });
    await expect(integrationDb.pool.query('DELETE FROM risque_instantanes')).rejects.toMatchObject({ code: '23514' });
  });
});
