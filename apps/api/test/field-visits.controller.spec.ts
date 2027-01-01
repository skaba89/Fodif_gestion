import { BadRequestException } from '@nestjs/common';
import { VisitReportDto } from '../src/field-visits/dto/field-visit.dto';
import { FieldVisitsController } from '../src/field-visits/field-visits.controller';
import { FieldVisitsRepository } from '../src/field-visits/field-visits.repository';

const ID = '11111111-1111-4111-8111-111111111111';

describe('FieldVisitsController', () => {
  const repository = { list: jest.fn(), choices: jest.fn(), mine: jest.fn(), plan: jest.fn(), report: jest.fn(), validate: jest.fn(), close: jest.fn() };
  const photos = { add: jest.fn(), report: jest.fn(), read: jest.fn() };
  const controller = new FieldVisitsController(repository as unknown as FieldVisitsRepository, photos as never);
  const request = { user: { sub: 'user' } } as never;
  const report: VisitReportDto = { cle: ID, revision: 0, dateVisite: '2026-06-10', periode: '2026-05-31', consentement: true, nombreEmployes: 3, preuveEmploi: 'CONSTAT' };
  beforeEach(() => jest.clearAllMocks());

  it('gives an agent only their own visits and reports in their name', () => {
    void controller.mine(request);
    void controller.report(request, ID, report);
    expect(repository.mine).toHaveBeenCalledWith('user');
    expect(photos.report).toHaveBeenCalledWith('user', ID, report);
  });

  it('stores nothing when a figure has no proof', () => {
    expect(() => controller.report(request, ID, { ...report, preuveEmploi: undefined })).toThrow(BadRequestException);
    expect(() => controller.report(request, ID, { ...report, photos: 1 })).toThrow(/accord/);
    expect(photos.report).not.toHaveBeenCalled();
  });

  it('serves a photo that no browser or proxy may keep', async () => {
    photos.read.mockResolvedValue(Buffer.from('image'));
    const response = { set: jest.fn() };
    await controller.photo(request, response as never, ID);
    void controller.addPhoto(request, ID, { cle: ID, numero: 1 });
    expect(response.set).toHaveBeenCalledWith(expect.objectContaining({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' }));
    expect(photos.read).toHaveBeenCalledWith('user', ID);
    expect(photos.add).toHaveBeenCalledWith('user', ID, { cle: ID, numero: 1 }, undefined);
  });

  it('decides on the version that was read, and separates a return from a cancellation', () => {
    const planned = { financementId: ID, agentId: ID, datePrevue: '2026-06-10', objet: 'Suivi' };
    void controller.list({ page: 1, limite: 25 });
    void controller.choices();
    void controller.plan(request, planned);
    void controller.validate(request, ID, { revision: 2 });
    void controller.return(request, ID, { revision: 2, motif: 'À revoir' });
    void controller.cancel(request, ID, { revision: 2, motif: 'Annulée' });
    expect(repository.plan).toHaveBeenCalledWith('user', planned);
    expect(repository.validate).toHaveBeenCalledWith('user', ID, 2);
    expect(repository.close.mock.calls).toEqual([['user', ID, 2, 'À revoir', 'A_CORRIGER'], ['user', ID, 2, 'Annulée', 'ANNULEE']]);
  });
});
