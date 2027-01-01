import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { BankLinesRepository } from './bank-lines.repository';
import { CreateBankLineDto } from './dto/bank-line.dto';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

@ApiTags('programs')
@ApiBearerAuth()
@Controller('programs/management/:id/bank-lines')
export class BankLinesController {
  constructor(private readonly lines: BankLinesRepository) {}

  @Get()
  @RequirePermissions('program.manage')
  list(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.lines.list(id);
  }

  @Post()
  @RequirePermissions('program.manage')
  create(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateBankLineDto,
  ) {
    return this.lines.create(request.user.sub, id, dto);
  }

  @Post(':lineId/approve')
  @RequirePermissions('program.approve')
  approve(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('lineId', new ParseUUIDPipe()) lineId: string,
  ) {
    return this.lines.approve(request.user.sub, id, lineId);
  }

  @Post(':lineId/archive')
  @RequirePermissions('program.approve')
  archive(
    @Req() request: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('lineId', new ParseUUIDPipe()) lineId: string,
  ) {
    return this.lines.archive(request.user.sub, id, lineId);
  }
}
