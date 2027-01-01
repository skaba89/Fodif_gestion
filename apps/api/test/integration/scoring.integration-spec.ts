/** Explainable score against a real PostgreSQL database: history, missing data, fairness measures and cockpit consistency. */
import { AgentApplicationsRepository } from '../../src/agent-applications/agent-applications.repository';
import { AgentApplicationsService } from '../../src/agent-applications/agent-applications.service';
import { ScoringQualityRepository } from '../../src/analytics/scoring-quality.repository';
import { AuthenticatedUser } from '../../src/auth/auth-user.interface';
import { CommitteeRepository } from '../../src/committee/committee.repository';
import { ScoringRepository } from '../../src/scoring/scoring.repository';
import { ScoringService } from '../../src/scoring/scoring.service';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEditableDossier, seedUser } from './support/fixtures';

describe('Explainable scoring (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let scoring: ScoringService;
  let quality: ScoringQualityRepository;
  let user: AuthenticatedUser;
  let modelId: string;
  const sql = (text: string, values: unknown[] = []) => integrationDb.pool.query(text, values);

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    scoring = new ScoringService(new ScoringRepository(integrationDb.db), new AgentApplicationsService(new AgentApplicationsRepository(integrationDb.db)));
    quality = new ScoringQualityRepository(integrationDb.db);
  }, 120_000);
  afterAll(async () => integrationDb.stop());

  beforeEach(async () => {
    await integrationDb.reset();
    user = { sub: (await seedUser(integrationDb.pool)).id, email: 'agent@fodip.test', roles: ['AGENT_FODIP'], permissions: [] };
    modelId = (await sql(`INSERT INTO modeles_scoring (code, nom, version) VALUES ('TEST', 'Modèle de test', 1) RETURNING id`)).rows[0].id;
    await sql(`INSERT INTO criteres_scoring (modele_id, code, libelle, poids, ordre_affichage) VALUES ($1, 'FINANCE', 'Finance', 60, 1), ($1, 'PROJET', 'Projet', 40, 2)`, [modelId]);
  });

  async function application(genre?: string) {
    const { dossierId, entrepriseId } = await seedEditableDossier(integrationDb.pool, { statut: 'EN_INSTRUCTION' });
    await sql('UPDATE dossiers_financement SET agent_responsable_id = $2 WHERE id = $1', [dossierId, user.sub]);
    if (genre) await sql(`INSERT INTO entreprise_dirigeants (entreprise_id, nom, genre, dirigeant_principal) VALUES ($1, 'Test', $2, TRUE)`, [entrepriseId, genre]);
    return dossierId;
  }
  const answers = (finance: number, projet: number, more: object = {}) => ({ criteres: [{ code: 'FINANCE', scoreObtenu: finance, ...more }, { code: 'PROJET', scoreObtenu: projet }] });

  it('keeps every calculation, its inputs and its missing data, and shows them to the committee', async () => {
    const dossierId = await application();
    await scoring.calculate(user, dossierId, answers(80, 80));
    const second = await scoring.calculate(user, dossierId, answers(70, 80, { donneeManquante: true, commentaire: 'Bilan attendu', provenance: 'DECLARATION' }));
    expect(second).toMatchObject({
      scoreTotal: '74.00', scoreMin: '32.00', scoreMax: '92.00', resultatFragile: true,
      criteres: [{ code: 'FINANCE', provenance: 'DECLARATION', donneeManquante: true }, { code: 'PROJET', provenance: null, donneeManquante: false }],
      calculs: [{ scoreTotal: '74.00' }, { scoreTotal: '80.00' }],
    });
    const seen = await new CommitteeRepository(integrationDb.db).findById(dossierId);
    expect(seen?.score).toMatchObject({ scoreTotal: '74.00', scoreMin: '32.00', nombreCalculs: 2, criteres: [{ provenance: 'DECLARATION', donneeManquante: true }, {}] });

    const kept = await sql('SELECT details FROM scores_calculs WHERE dossier_id = $1 ORDER BY id LIMIT 1', [dossierId]);
    expect(kept.rows[0].details[0]).toMatchObject({ code: 'FINANCE', poids: '60.000', score_obtenu: 80 });
    for (const change of ['UPDATE scores_calculs SET score_total = 1', 'DELETE FROM scores_calculs']) await expect(sql(change)).rejects.toMatchObject({ code: '23514' });
  });

  it('refuses a criterion about who the person is', async () => {
    for (const label of ['Genre du dirigeant', 'Nationalité', 'Appartenance ethnique', 'Situation matrimoniale']) {
      await expect(sql(`INSERT INTO criteres_scoring (modele_id, code, libelle, poids) VALUES ($1, 'X', $2, 10)`, [modelId, label])).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('measures groups and stability on the same scores as the cockpit, and hides small groups', async () => {
    for (let index = 0; index < 5; index += 1) await scoring.calculate(user, await application('FEMME'), answers(80, 80));
    const last = await application('HOMME');
    await scoring.calculate(user, last, answers(20, 20));
    await scoring.calculate(user, last, answers(50, 50, { donneeManquante: true, commentaire: 'Bilan attendu' }));
    await sql(`INSERT INTO decisions_comite (dossier_id, decision, date_decision) VALUES ($1, 'APPROUVE', NOW())`, [last]);

    expect(await quality.summary()).toMatchObject({ nombre: 6, moyenne: '75.00', faible: 5, modere: 1, eleve: 0, avecDonneeManquante: 1, fragiles: 1, sansProvenance: 6, sansJustification: 6 });
    const cockpit = await sql('SELECT COUNT(score_total)::int AS nombre, ROUND(AVG(score_total), 2)::text AS moyenne FROM analytics.vw_dossier_portfolio');
    expect(await quality.summary()).toMatchObject(cockpit.rows[0]);

    const groups = (await quality.groups()).filter((row) => row.axe === 'GENRE_DIRIGEANT');
    expect(groups).toEqual([
      { axe: 'GENRE_DIRIGEANT', groupe: 'FEMME', nombre: 5, moyenne: '80.00', ecart: '5.00', favorablePct: '100.00' },
      { axe: 'GENRE_DIRIGEANT', groupe: 'HOMME', nombre: 1, moyenne: null, ecart: null, favorablePct: null },
    ]);
    expect(await quality.stability()).toEqual({ suivis: 6, recalcules: 1, ecartMoyen: '30.00', ecartMax: '30.00', changementsNiveau: 1 });
    // The committee may approve against the model: the difference is reported, never blocked.
    expect(await quality.decisions()).toEqual([{ recommandation: 'FAVORABLE_SOUS_CONDITIONS', decision: 'APPROUVE', nombre: 1 }]);
  });
});
