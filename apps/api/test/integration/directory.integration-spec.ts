/** Directory against a real PostgreSQL database: nothing visible without agreement, check and acceptance. */
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DirectoryRepository } from '../../src/directory/directory.repository';
import { ProfileDto, SearchDirectoryDto } from '../../src/directory/dto/directory.dto';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEditableDossier, seedUserWithRoles } from './support/fixtures';

describe('Business directory (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let directory: DirectoryRepository;
  let reviewer: string;
  let supplier: { user: string; company: string };
  let buyer: { user: string; company: string };
  const sql = (text: string, values: unknown[] = []) => integrationDb.pool.query(text, values);
  const content = (values: Partial<ProfileDto> = {}): ProfileDto => ({ titre: 'Sachets 100% papier', description: 'Fabrication de sachets.', maillon: 'PRODUCTION', contactEmail: 'vente@alpha.example', accord: true, ...values });
  const search = async (values: Partial<SearchDirectoryDto> = {}) => (await directory.search(buyer.company, { type: 'FICHE', page: 1, ...values })).resultats;
  const member = async () => ({ user: (await seedUserWithRoles(integrationDb.pool, ['PME'])).id, company: (await seedEditableDossier(integrationDb.pool, {})).entrepriseId });
  const publish = async (id: string, version = 1) => directory.review(reviewer, id, { version, decision: 'PUBLIEE' });
  const publishedPair = async () => {
    const profile = (await directory.saveProfile(supplier.user, supplier.company, content())).id;
    const need = (await directory.addNeed(buyer.user, buyer.company, { ...content({ titre: 'Besoin de sachets', contactEmail: 'achats@beta.example' }), dateLimite: '2099-01-01' })).id;
    await publish(profile);
    await publish(need);
    return { profile, need };
  };

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    directory = new DirectoryRepository(integrationDb.db);
  }, 120_000);
  afterAll(async () => integrationDb.stop());
  beforeEach(async () => {
    await integrationDb.reset();
    reviewer = (await seedUserWithRoles(integrationDb.pool, ['AGENT_FODIP'])).id;
    supplier = await member();
    buyer = await member();
  });

  it('publishes only the checked version, and takes a changed profile offline', async () => {
    const { id } = await directory.saveProfile(supplier.user, supplier.company, content());
    expect(await search()).toEqual([]);
    expect(await directory.pending()).toMatchObject([{ id, version: 1 }]);
    await directory.saveProfile(supplier.user, supplier.company, content({ titre: 'Nouveau titre' }));
    await expect(publish(id, 1)).rejects.toBeInstanceOf(ConflictException);
    await publish(id, 2);
    const [result] = await search();
    expect(result).toMatchObject({ id, titre: 'Nouveau titre', estLaMienne: false });
    expect(JSON.stringify(result)).not.toContain('vente@alpha.example');
    await directory.saveProfile(supplier.user, supplier.company, content());
    expect(await search()).toEqual([]);
    expect((await sql(`SELECT COUNT(*)::INT AS total FROM annuaire_publications`)).rows[0].total).toBe(1);
  });

  it('treats the search text as text, and hides expired needs', async () => {
    const { need } = await publishedPair();
    expect(await search({ q: '100%' })).toHaveLength(1);
    expect(await search({ q: '1%r' })).toEqual([]);
    expect(await search({ maillon: 'SERVICES' })).toEqual([]);
    expect(await search({ type: 'BESOIN' })).toMatchObject([{ id: need, estLaMienne: true }]);
    await sql(`UPDATE annuaire_publications SET date_limite = CURRENT_DATE - 1 WHERE id = $1`, [need]);
    expect(await search({ type: 'BESOIN' })).toEqual([]);
    await expect(directory.propose(supplier.user, supplier.company, need)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('shares the addresses only after acceptance, and hides them after a withdrawal', async () => {
    const { profile, need } = await publishedPair();
    await Promise.all([directory.propose(supplier.user, supplier.company, need), directory.propose(supplier.user, supplier.company, need)]);
    const [received] = (await directory.own(buyer.company)).relations;
    expect(received).toMatchObject({ statut: 'PROPOSEE', aDecider: true, contactEmail: null });
    expect((await directory.own(supplier.company)).relations).toMatchObject([{ aDecider: false, contactEmail: null }]);
    await expect(directory.decide(supplier.user, supplier.company, received.id, true)).rejects.toBeInstanceOf(NotFoundException);
    await directory.decide(buyer.user, buyer.company, received.id, true);
    expect((await directory.own(buyer.company)).relations).toMatchObject([{ statut: 'ACCEPTEE', contactEmail: 'vente@alpha.example' }]);
    expect((await directory.own(supplier.company)).relations).toMatchObject([{ contactEmail: 'achats@beta.example' }]);
    await expect(directory.decide(buyer.user, buyer.company, received.id, false)).rejects.toBeInstanceOf(NotFoundException);
    await directory.withdraw(supplier.user, supplier.company, profile);
    expect((await directory.own(buyer.company)).relations).toEqual([]);
    expect(await search()).toEqual([]);
  });

  it('refuses another company’s publication, an own need and a company without profile', async () => {
    const { profile, need } = await publishedPair();
    await expect(directory.withdraw(buyer.user, buyer.company, profile)).rejects.toBeInstanceOf(NotFoundException);
    await expect(directory.propose(buyer.user, buyer.company, need)).rejects.toBeInstanceOf(ConflictException);
    const other = await member();
    await expect(directory.propose(other.user, other.company, need)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('keeps the person who agreed from publishing, and exports only counts', async () => {
    const { id } = await directory.saveProfile(supplier.user, supplier.company, content());
    await expect(directory.review(supplier.user, id, { version: 1, decision: 'PUBLIEE' })).rejects.toBeInstanceOf(ConflictException);
    await publish(id);
    expect(await directory.summary()).toEqual([{ type: 'FICHE', maillon: 'PRODUCTION', region: 'Non renseignée', nombre: 1 }]);
  });
});
