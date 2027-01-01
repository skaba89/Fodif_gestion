import { BadRequestException } from '@nestjs/common';
import { IndicatorsController } from '../src/analytics/indicators.controller';
import { EXPORT_LIMIT, IndicatorsRepository } from '../src/analytics/indicators.repository';

describe('IndicatorsController', () => {
  const row = { reference: 'FIN-1', date: '2026-04-01', montant: '300.20', raisonSociale: '=cmd|calc', region: null, secteur: 'A;B', programme: null, produit: null, banque: null };
  const repository = {
    totals: jest.fn().mockResolvedValue([]), breakdown: jest.fn().mockResolvedValue([]), controls: jest.fn().mockResolvedValue([]), choices: jest.fn().mockResolvedValue({}),
    count: jest.fn(), detail: jest.fn().mockResolvedValue([row]), exportFacts: jest.fn().mockResolvedValue([row]),
  };
  const controller = new IndicatorsController(repository as unknown as IndicatorsRepository);
  const request = { user: { sub: 'user' } } as never;
  const query = { axe: 'REGION' as const, indicateur: 'DECAISSE' as const, page: 1 };
  beforeEach(() => jest.clearAllMocks());

  it('refuses a reversed period before reading anything', async () => {
    await expect(controller.overview({ ...query, from: '2026-02-01', to: '2026-01-01' })).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.totals).not.toHaveBeenCalled();
    expect((await controller.overview(query)).taux.every((rate) => rate.valeurPct === null)).toBe(true);
  });

  it('counts pages, the last one being partial', async () => {
    repository.count.mockResolvedValue(51);
    expect(await controller.detail(query)).toMatchObject({ total: 51, pages: 2, lignes: [row] });
    repository.count.mockResolvedValue(0);
    expect(await controller.detail(query)).toMatchObject({ pages: 1 });
  });

  it('exports safe cells, and refuses a file that would be cut', async () => {
    const response = { set: jest.fn() };
    repository.count.mockResolvedValue(EXPORT_LIMIT);
    const file = await controller.export(request, response as never, query);
    expect((file.getStream().read() as Buffer).toString()).toContain(`FIN-1;2026-04-01;300.20;'=cmd|calc;;"A;B";;;\r\n`);
    repository.count.mockResolvedValue(EXPORT_LIMIT + 1);
    await expect(controller.export(request, response as never, query)).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.exportFacts).toHaveBeenCalledTimes(1);
  });
});
