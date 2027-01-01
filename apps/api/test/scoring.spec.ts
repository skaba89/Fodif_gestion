import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ScoringQualityController } from '../src/analytics/scoring-quality.controller';
import { SaveScoreDto } from '../src/scoring/dto/save-score.dto';
import { ScoringController } from '../src/scoring/scoring.controller';
import { ScoringService } from '../src/scoring/scoring.service';

const user = { sub: 'agent-1', email: 'agent@fodip.test', roles: ['AGENT_FODIP'], permissions: [] };
const model = { id: 'm1', criteres: [{ id: 'c1', code: 'FINANCE', poids: '100', scoreMax: '100' }] };
const answer = { criteres: [{ code: 'FINANCE', scoreObtenu: 60 }] };

function build(application: unknown = { statut: 'EN_INSTRUCTION', agentResponsableId: 'agent-1' }, active: unknown = model) {
  const repository = { findApplication: jest.fn().mockResolvedValue(application), getActiveModel: jest.fn().mockResolvedValue(active), getScore: jest.fn().mockResolvedValue(null), save: jest.fn().mockResolvedValue({ id: 's1' }) };
  const applications = { get: jest.fn().mockResolvedValue({}) };
  return { repository, applications, controller: new ScoringController(new ScoringService(repository as never, applications as never)) };
}
const request = { user } as never;

describe('Scoring', () => {
  it('stores the score of the assigned agent and refuses everything else', async () => {
    const { controller, repository } = build();
    await expect(controller.calculate(request, 'd1', answer)).resolves.toEqual({ id: 's1' });
    expect(repository.save).toHaveBeenCalledWith('d1', 'm1', 'agent-1', expect.objectContaining({ scoreTotal: 60, niveauRisque: 'MODERE', scoreMin: 60, scoreMax: 60 }));
    await expect(controller.calculate(request, 'd1', { criteres: [{ ...answer.criteres[0], donneeManquante: true }] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(build(null).controller.calculate(request, 'd1', answer)).rejects.toBeInstanceOf(NotFoundException);
    await expect(build({ statut: 'EN_INSTRUCTION', agentResponsableId: 'other' }).controller.calculate(request, 'd1', answer)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(build(undefined, null).controller.calculate(request, 'd1', answer)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reads the score behind the boundary of the application', async () => {
    const { controller, applications } = build();
    await expect(controller.get(request, 'd1')).resolves.toEqual({ modele: model, score: null });
    expect(applications.get).toHaveBeenCalledWith(user, 'd1');
    await expect(build(undefined, null).controller.get(request, 'd1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('accepts known sources only', () => {
    const errors = (more: object) => validateSync(plainToInstance(SaveScoreDto, { criteres: [{ ...answer.criteres[0], ...more }] }));
    expect(errors({ provenance: 'PIECE', donneeManquante: true })).toHaveLength(0);
    expect(errors({ provenance: 'RUMEUR' })).toHaveLength(1);
    expect(errors({ donneeManquante: 'oui' })).toHaveLength(1);
  });

  it('gathers the quality measures with the minimum group size', async () => {
    const quality = { summary: async () => ({ nombre: 1 }), groups: async () => [], stability: async () => ({ suivis: 0 }), decisions: async () => [] };
    await expect(new ScoringQualityController(quality as never).overview()).resolves.toMatchObject({ effectifMinimal: 5, synthese: { nombre: 1 }, stabilite: { suivis: 0 } });
  });
});
