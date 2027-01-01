import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { createHash } from 'node:crypto';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { CreateStatementImportDto, RejectStatementImportDto } from './dto/statement-import.dto';
import { parseStatement, STATEMENT_FORMAT } from './statement-csv';
import { StatementImportsRepository } from './statement-imports.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

@ApiTags('bank-reconciliations')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP', 'ANALYSTE', 'AUDITEUR')
@Controller('bank-reconciliations/imports')
export class StatementImportsController {
  constructor(private readonly imports: StatementImportsRepository) {}

  @Get()
  @RequirePermissions('reconciliation.read')
  async list() {
    return { items: await this.imports.list() };
  }

  @Get(':id')
  @RequirePermissions('reconciliation.read')
  find(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.imports.find(id);
  }

  @Post()
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('reconciliation.manage')
  async create(@Req() request: AuthenticatedRequest, @Body() dto: CreateStatementImportDto) {
    const statement = parseStatement(dto.contenu);
    if (!statement.ok) throw new BadRequestException(statement.errors);
    const id = await this.imports.create(request.user.sub, {
      banqueId: dto.banqueId, nomFichier: dto.nomFichier.trim(), format: STATEMENT_FORMAT,
      empreinte: createHash('sha256').update(dto.contenu).digest('hex'),
      lines: statement.lines, totalDebit: statement.totalDebit, totalCredit: statement.totalCredit,
    });
    return this.imports.find(id);
  }

  @Post(':id/integrate')
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('reconciliation.manage')
  async integrate(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.imports.integrate(request.user.sub, id);
    return this.imports.find(id);
  }

  @Post(':id/reject')
  @RequireRoles('DIRECTION_FODIP')
  @RequirePermissions('reconciliation.manage')
  async reject(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RejectStatementImportDto) {
    await this.imports.reject(request.user.sub, id, dto.motif.trim());
    return this.imports.find(id);
  }
}
