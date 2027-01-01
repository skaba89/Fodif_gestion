import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { MIN_GROUP, ScoringQualityRepository } from './scoring-quality.repository';

@ApiTags('analytics')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP', 'ANALYSTE')
@RequirePermissions('dashboard.read')
@Controller('analytics/scoring-quality')
export class ScoringQualityController {
  constructor(private readonly quality: ScoringQualityRepository) {}

  @Get()
  async overview() {
    const [synthese, groupes, stabilite, decisions] = await Promise.all([
      this.quality.summary(), this.quality.groups(), this.quality.stability(), this.quality.decisions(),
    ]);
    return { calculeAt: new Date().toISOString(), effectifMinimal: MIN_GROUP, synthese, groupes, stabilite, decisions };
  }
}
