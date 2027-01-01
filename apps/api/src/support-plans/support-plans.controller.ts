import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { csvCell } from '../analytics/indicator-contract';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { compareMoney } from '../money';
import { AttendanceDto, ClosePlanDto, MeasureDto, OpenPlanDto, StepDto, TrainingDto, TrainingStateDto } from './dto/support-plan.dto';
import { SupportPlansRepository } from './support-plans.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

const Id = () => Param('id', new ParseUUIDPipe());
const today = () => new Date().toISOString().slice(0, 10);

function company(user: AuthenticatedUser): string {
  if (!user.entrepriseId) throw new ForbiddenException('Enterprise scope is required');
  return user.entrepriseId;
}

@ApiTags('support-plans')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP')
@RequirePermissions('support.manage')
@Controller('support-plans')
export class SupportPlansController {
  constructor(private readonly plans: SupportPlansRepository) {}

  /** The analyst gets the catalogue and the totals; companies, plans and choices are for the Direction only. */
  @Get()
  @RequireRoles('DIRECTION_FODIP', 'ANALYSTE')
  @RequirePermissions('support.summary.read')
  async overview(@Req() request: AuthenticatedRequest) {
    if (!request.user.roles.includes('DIRECTION_FODIP')) {
      const [formations, synthese] = await Promise.all([this.plans.trainings(false), this.plans.summary()]);
      return { plans: [], formations, choix: null, synthese };
    }
    const [plans, formations, choix, synthese] = await Promise.all([this.plans.plans({}), this.plans.trainings(false), this.plans.choices(), this.plans.summary()]);
    return { plans, formations, choix, synthese };
  }

  @Post()
  open(@Req() request: AuthenticatedRequest, @Body() dto: OpenPlanDto) { return this.plans.openPlan(request.user.sub, dto); }

  @Post('trainings')
  addTraining(@Req() request: AuthenticatedRequest, @Body() dto: TrainingDto) { return this.plans.addTraining(request.user.sub, dto); }

  @Post('trainings/:id/state')
  @HttpCode(200)
  setState(@Req() request: AuthenticatedRequest, @Id() id: string, @Body() dto: TrainingStateDto) { return this.plans.setTrainingState(request.user.sub, id, dto.actif); }

  @Get('export')
  async export(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    const rows = await this.plans.summary();
    await this.plans.auditExport(request.user.sub, rows.length);
    response.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="accompagnement-synthese.csv"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const lines = rows.map((row) => [row.formation, row.prevues, row.suivies, row.absences, row.confirmees, row.heures, row.mesurees, row.atteintes].map((value) => csvCell(String(value))).join(';'));
    return new StreamableFile(Buffer.from(`\uFEFF${['formation;prevues;suivies;absences;confirmees;heures;mesurees;objectifs_atteints', ...lines].join('\r\n')}\r\n`));
  }

  @Get('assigned')
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('support.own.follow')
  async assigned(@Req() request: AuthenticatedRequest) {
    const [plans, formations] = await Promise.all([this.plans.plans({ agentId: request.user.sub }), this.plans.trainings(true)]);
    return { plans, formations };
  }

  @Get('me')
  @RequireRoles('PME')
  @RequirePermissions('support.own.read')
  own(@Req() request: AuthenticatedRequest) { return this.plans.plans({ entrepriseId: company(request.user) }); }

  @Post('steps/:id/attendance')
  @HttpCode(200)
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('support.own.follow')
  attendance(@Req() request: AuthenticatedRequest, @Id() id: string, @Body() dto: AttendanceDto) {
    if (dto.dateSeance > today()) throw new BadRequestException('La séance n’a pas encore eu lieu');
    if (dto.present !== (dto.heures != null)) throw new BadRequestException('Indiquez les heures suivies, seulement en cas de présence');
    return this.plans.recordAttendance(request.user.sub, id, dto);
  }

  @Post('steps/:id/measure')
  @HttpCode(200)
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('support.own.follow')
  measure(@Req() request: AuthenticatedRequest, @Id() id: string, @Body() dto: MeasureDto) {
    if (dto.dateMesure > today()) throw new BadRequestException('La date de mesure est dans le futur');
    return this.plans.recordMeasure(request.user.sub, id, dto);
  }

  @Post('steps/:id/confirm')
  @HttpCode(200)
  @RequireRoles('PME')
  @RequirePermissions('support.own.read')
  confirm(@Req() request: AuthenticatedRequest, @Id() id: string) { return this.plans.confirm(request.user.sub, company(request.user), id); }

  @Post(':id/steps')
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('support.own.follow')
  addStep(@Req() request: AuthenticatedRequest, @Id() id: string, @Body() dto: StepDto) {
    if (compareMoney(dto.valeurDepart, dto.valeurCible) === 0) throw new BadRequestException('La cible doit être différente de la valeur de départ');
    return this.plans.addStep(request.user.sub, id, dto);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@Req() request: AuthenticatedRequest, @Id() id: string, @Body() dto: ClosePlanDto) { return this.plans.closePlan(request.user.sub, id, dto.bilan); }
}
