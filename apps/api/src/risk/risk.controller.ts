import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { ProposeThresholdDto, StressQueryDto } from './dto/risk.dto';
import { stress } from './risk-policy';
import { RiskRepository } from './risk.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

@ApiTags('risk')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP', 'ANALYSTE', 'AUDITEUR')
@RequirePermissions('risk.read')
@Controller('risk')
export class RiskController {
  constructor(private readonly risk: RiskRepository) {}

  @Get()
  async overview(@Query() query: StressQueryDto) {
    const [report, seuils, instantanes, paiementsNonAffectes] = await Promise.all([
      this.risk.report(), this.risk.thresholds(), this.risk.snapshots(), this.risk.unallocatedPayments(),
    ]);
    return { ...report, scenario: stress(report, query.emprunteurs, query.perte), seuils, instantanes, paiementsNonAffectes };
  }

  @Get('snapshots/:id')
  snapshot(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.risk.snapshot(id);
  }

  @Post('snapshots')
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('risk.manage')
  async createSnapshot(@Req() request: AuthenticatedRequest) {
    await this.risk.createSnapshot(request.user.sub);
    return { instantanes: await this.risk.snapshots() };
  }

  @Post('thresholds')
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('risk.manage')
  async propose(@Req() request: AuthenticatedRequest, @Body() dto: ProposeThresholdDto) {
    await this.risk.proposeThreshold(request.user.sub, dto);
    return { seuils: await this.risk.thresholds() };
  }

  @Post('thresholds/:id/approve')
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('risk.manage')
  async approve(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.risk.decideThreshold(request.user.sub, id, true);
    return { seuils: await this.risk.thresholds() };
  }

  @Post('thresholds/:id/refuse')
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('risk.manage')
  async refuse(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.risk.decideThreshold(request.user.sub, id, false);
    return { seuils: await this.risk.thresholds() };
  }
}
