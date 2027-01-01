import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { AcceptClaimDto, DeclareClaimDto, GuaranteeReasonDto, ProposeGuaranteeDto, RecordGuaranteeOperationDto } from './dto/guarantee.dto';
import { GuaranteeClaimsRepository } from './guarantee-claims.repository';
import { GuaranteesRepository } from './guarantees.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

function bankOf(user: AuthenticatedUser): string {
  if (!user.partenaireBancaireId) throw new ForbiddenException('Partner bank scope is required');
  return user.partenaireBancaireId;
}

@ApiTags('guarantees')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP')
@RequirePermissions('guarantee.manage')
@Controller('guarantees')
export class GuaranteesController {
  constructor(private readonly guarantees: GuaranteesRepository, private readonly claims: GuaranteeClaimsRepository) {}

  @Get()
  @RequireRoles('DIRECTION_FODIP', 'ANALYSTE', 'AUDITEUR', 'COMITE_FINANCEMENT')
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

  @Get('partner')
  @RequireRoles('PARTENAIRE_BANCAIRE')
  @RequirePermissions('guarantee.claim')
  partnerList(@Req() request: AuthenticatedRequest) {
    return this.guarantees.listForBank(bankOf(request.user));
  }

  @Post('partner/:id/claims')
  @RequireRoles('PARTENAIRE_BANCAIRE')
  @RequirePermissions('guarantee.claim')
  async partnerClaim(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: DeclareClaimDto) {
    const bankId = bankOf(request.user);
    await this.claims.declare(request.user.sub, id, dto, bankId);
    return this.guarantees.listForBank(bankId);
  }

  @Post(':id/claims')
  async claim(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: DeclareClaimDto) {
    await this.claims.declare(request.user.sub, id, dto, null);
    return this.guarantees.overview();
  }

  @Post('claims/:id/accept')
  async acceptClaim(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: AcceptClaimDto) {
    await this.claims.accept(request.user.sub, id, dto);
    return this.guarantees.overview();
  }

  @Post('claims/:id/reject')
  async rejectClaim(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: GuaranteeReasonDto) {
    await this.claims.reject(request.user.sub, id, dto.motif.trim());
    return this.guarantees.overview();
  }

  @Post('claims/:id/operations')
  async recordOperation(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RecordGuaranteeOperationDto) {
    await this.claims.record(request.user.sub, id, dto);
    return this.guarantees.overview();
  }

  @Post('operations/:id/validate')
  async validateOperation(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.claims.control(request.user.sub, id, true);
    return this.guarantees.overview();
  }

  @Post('operations/:id/reject')
  async rejectOperation(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.claims.control(request.user.sub, id, false);
    return this.guarantees.overview();
  }
}
