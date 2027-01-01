import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { GuaranteeReasonDto, ProposeGuaranteeDto } from './dto/guarantee.dto';
import { GuaranteesRepository } from './guarantees.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

@ApiTags('guarantees')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP')
@RequirePermissions('guarantee.manage')
@Controller('guarantees')
export class GuaranteesController {
  constructor(private readonly guarantees: GuaranteesRepository) {}

  @Get()
  @RequireRoles('DIRECTION_FODIP', 'ANALYSTE', 'AUDITEUR')
  @RequirePermissions('guarantee.read')
  overview() {
    return this.guarantees.overview();
  }

  @Post()
  propose(@Req() request: AuthenticatedRequest, @Body() dto: ProposeGuaranteeDto) {
    return this.guarantees.propose(request.user.sub, dto);
  }

  @Post(':id/engage')
  engage(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: GuaranteeReasonDto) {
    return this.guarantees.engage(request.user.sub, id, dto.motif.trim());
  }

  @Post(':id/refuse')
  refuse(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: GuaranteeReasonDto) {
    return this.guarantees.refuse(request.user.sub, id, dto.motif.trim());
  }

  @Post(':id/release-request')
  requestRelease(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: GuaranteeReasonDto) {
    return this.guarantees.requestRelease(request.user.sub, id, dto.motif.trim());
  }

  @Post(':id/release-confirm')
  confirmRelease(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.guarantees.decideRelease(request.user.sub, id, true);
  }

  @Post(':id/release-cancel')
  cancelRelease(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.guarantees.decideRelease(request.user.sub, id, false);
  }
}
