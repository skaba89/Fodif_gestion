import { BadRequestException, Controller, Get, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { IndicatorDetailQueryDto, IndicatorQueryDto } from './dto/indicator-query.dto';
import { buildIndicators, csvCell } from './indicator-contract';
import { EXPORT_LIMIT, IndicatorsRepository, PAGE_SIZE } from './indicators.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

function checkPeriod(query: IndicatorQueryDto) {
  if (query.from && query.to && query.from > query.to) throw new BadRequestException('Le début de la période doit précéder sa fin');
}

@ApiTags('analytics')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP', 'ANALYSTE')
@RequirePermissions('dashboard.read')
@Controller('analytics/indicators')
export class IndicatorsController {
  constructor(private readonly indicators: IndicatorsRepository) {}

  @Get()
  async overview(@Query() query: IndicatorQueryDto) {
    checkPeriod(query);
    const [totals, ventilation, controles, filtres] = await Promise.all([
      this.indicators.totals(query), this.indicators.breakdown(query), this.indicators.controls(), this.indicators.choices(),
    ]);
    return { calculeAt: new Date().toISOString(), ...buildIndicators(totals), ventilation, controles, filtres };
  }

  @Get('detail')
  async detail(@Query() query: IndicatorDetailQueryDto) {
    checkPeriod(query);
    const [total, lignes] = await Promise.all([this.indicators.count(query), this.indicators.detail(query)]);
    return { indicateur: query.indicateur, page: query.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, lignes };
  }

  @Get('export')
  async export(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response, @Query() query: IndicatorDetailQueryDto) {
    checkPeriod(query);
    if ((await this.indicators.count(query)) > EXPORT_LIMIT) throw new BadRequestException(`Plus de ${EXPORT_LIMIT} lignes : réduisez la période ou ajoutez un filtre`);
    const rows = await this.indicators.exportFacts(request.user.sub, query);
    const lines = rows.map((row) => [row.reference, row.date, row.montant, row.raisonSociale, row.region, row.secteur, row.programme, row.produit, row.banque].map(csvCell).join(';'));
    response.set({
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="indicateur-${query.indicateur.toLowerCase()}.csv"`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(Buffer.from(`\uFEFF${['reference;date;montant_gnf;entreprise;region;secteur;programme;produit;banque', ...lines].join('\r\n')}\r\n`));
  }
}
