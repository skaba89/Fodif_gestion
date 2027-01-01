import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DirectoryController } from '../src/directory/directory.controller';
import { DirectoryRepository } from '../src/directory/directory.repository';

const ID = '11111111-1111-4111-8111-111111111111';

describe('DirectoryController', () => {
  const repository = {
    search: jest.fn().mockResolvedValue({ total: 0 }), own: jest.fn(), saveProfile: jest.fn(), addNeed: jest.fn(), withdraw: jest.fn(),
    propose: jest.fn(), decide: jest.fn(), pending: jest.fn(), review: jest.fn(), auditExport: jest.fn(),
    summary: jest.fn().mockResolvedValue([
      { type: 'FICHE', maillon: 'PRODUCTION', region: '=Conakry', nombre: 1 }, { type: 'FICHE', maillon: 'SERVICES', region: 'Kindia', nombre: 7 },
    ]),
  };
  const controller = new DirectoryController(repository as unknown as DirectoryRepository);
  const as = (entrepriseId: string | null) => ({ user: { sub: 'user', entrepriseId } }) as never;
  const content = { titre: 'Sachets', description: 'Fabrication de sachets.', maillon: 'PRODUCTION' as const, contactEmail: 'a@b.example', accord: true };
  beforeEach(() => jest.clearAllMocks());

  it('always uses the company of the session, and refuses an account without one', async () => {
    await controller.search(as('mine'), { type: 'FICHE', page: 1 });
    await controller.own(as('mine'));
    await controller.saveProfile(as('mine'), content);
    await controller.withdraw(as('mine'), ID);
    await controller.propose(as('mine'), ID);
    await controller.decide(as('mine'), ID, { accepte: true });
    expect(repository.search).toHaveBeenCalledWith('mine', expect.anything());
    expect(repository.own).toHaveBeenCalledWith('mine');
    expect(repository.saveProfile).toHaveBeenCalledWith('user', 'mine', content);
    expect(repository.withdraw).toHaveBeenCalledWith('user', 'mine', ID);
    expect(repository.propose).toHaveBeenCalledWith('user', 'mine', ID);
    expect(repository.decide).toHaveBeenCalledWith('user', 'mine', ID, true);
    expect(() => controller.own(as(null))).toThrow(ForbiddenException);
  });

  it('stores neither a phone number nor an expired need', () => {
    expect(() => controller.saveProfile(as('mine'), { ...content, description: 'Appelez le 620 00 00 00' })).toThrow(BadRequestException);
    expect(() => controller.addNeed(as('mine'), { ...content, dateLimite: '2020-01-01' })).toThrow('dépassée');
    expect(repository.saveProfile).not.toHaveBeenCalled();
    void controller.addNeed(as('mine'), { ...content, dateLimite: '2999-01-01' });
    expect(repository.addNeed).toHaveBeenCalledTimes(1);
  });

  it('asks the reviewer for a reason when refusing', () => {
    void controller.pending();
    expect(() => controller.review(as(null), ID, { version: 1, decision: 'REFUSEE', motif: '  ' })).toThrow(BadRequestException);
    void controller.review(as(null), ID, { version: 1, decision: 'PUBLIEE' });
    expect(repository.review).toHaveBeenCalledTimes(1);
  });

  it('exports masked counts, without a live formula, and leaves a trace', async () => {
    const response = { set: jest.fn() };
    const file = await controller.export(as(null), response as never);
    const text = (file.getStream().read() as Buffer).toString();
    expect(text).toContain("FICHE;PRODUCTION;'=Conakry;moins de 3\r\n");
    expect(text).toContain('FICHE;SERVICES;Kindia;7\r\n');
    expect(repository.auditExport).toHaveBeenCalledWith('user', 2);
    expect(response.set).toHaveBeenCalledWith(expect.objectContaining({ 'Cache-Control': 'private, no-store' }));
  });
});
