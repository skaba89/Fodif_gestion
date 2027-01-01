import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { csvCell } from '../analytics/indicator-contract';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { maskedCount, SEARCH_CRITERIA, textProblem } from './directory-policy';
import { DirectoryRepository } from './directory.repository';
import { NeedDto, ProfileDto, RelationDecisionDto, ReviewPublicationDto, SearchDirectoryDto } from './dto/directory.dto';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

function company(user: AuthenticatedUser): string {
  if (!user.entrepriseId) throw new ForbiddenException('Enterprise scope is required');
  return user.entrepriseId;
}

function checkText(dto: ProfileDto) {
  const problem = textProblem(dto);
  if (problem) throw new BadRequestException(problem);
}

@ApiTags('directory')
@ApiBearerAuth()
@RequireRoles('PME')
@RequirePermissions('directory.own.manage')
@Controller('directory')
export class DirectoryController {
  constructor(private readonly directory: DirectoryRepository) {}

  @Get()
  async search(@Req() request: AuthenticatedRequest, @Query() query: SearchDirectoryDto) {
    return { criteres: SEARCH_CRITERIA, ...(await this.directory.search(company(request.user), query)) };
  }

  @Get('me')
  own(@Req() request: AuthenticatedRequest) { return this.directory.own(company(request.user)); }

  @Post('me/profile')
  @HttpCode(200)
  saveProfile(@Req() request: AuthenticatedRequest, @Body() dto: ProfileDto) {
    checkText(dto);
    return this.directory.saveProfile(request.user.sub, company(request.user), dto);
  }

  @Post('me/needs')
  addNeed(@Req() request: AuthenticatedRequest, @Body() dto: NeedDto) {
    checkText(dto);
    if (dto.dateLimite < new Date().toISOString().slice(0, 10)) throw new BadRequestException('La date limite est dépassée');
    return this.directory.addNeed(request.user.sub, company(request.user), dto);
  }

  @Post('me/publications/:id/withdraw')
  @HttpCode(204)
  withdraw(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.directory.withdraw(request.user.sub, company(request.user), id);
  }

  @Post('needs/:id/interest')
  @HttpCode(204)
  propose(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.directory.propose(request.user.sub, company(request.user), id);
  }

  @Post('relations/:id/decision')
  @HttpCode(204)
  decide(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RelationDecisionDto) {
    return this.directory.decide(request.user.sub, company(request.user), id, dto.accepte);
  }

  @Get('review')
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('directory.review')
  pending() { return this.directory.pending(); }

  @Post('review/:id')
  @HttpCode(204)
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('directory.review')
  review(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ReviewPublicationDto) {
    if (dto.decision === 'REFUSEE' && (dto.motif ?? '').trim().length < 3) throw new BadRequestException('Indiquez le motif du refus');
    return this.directory.review(request.user.sub, id, dto);
  }

  /** Aggregates only: no company leaves the directory through an export. */
  @Get('summary')
  @RequireRoles('DIRECTION_FODIP', 'ANALYSTE')
  @RequirePermissions('dashboard.read')
  async summary() { return (await this.directory.summary()).map((row) => ({ ...row, nombre: maskedCount(row.nombre) })); }

  @Get('summary/export')
  @RequireRoles('DIRECTION_FODIP', 'ANALYSTE')
  @RequirePermissions('dashboard.read')
  async export(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    const rows = await this.summary();
    await this.directory.auditExport(request.user.sub, rows.length);
    response.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="annuaire-synthese.csv"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const lines = rows.map((row) => [row.type, row.maillon, row.region, row.nombre].map(csvCell).join(';'));
    return new StreamableFile(Buffer.from(`\uFEFF${['type;maillon;region;entreprises', ...lines].join('\r\n')}\r\n`));
  }
}
