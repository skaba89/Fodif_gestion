import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { CashFlowService } from './cash-flow.service';
import { ManualMonthDto } from './dto/manual-month.dto';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

@ApiTags('cash-flow')
@ApiBearerAuth()
@RequireRoles('PME')
@RequirePermissions('cashflow.own.manage')
@Controller('cash-flow')
export class CashFlowController {
  constructor(private readonly cashFlow: CashFlowService) {}

  @Get('me')
  own(@Req() request: AuthenticatedRequest) { return this.cashFlow.own(request.user); }

  @Post('me/consent')
  @HttpCode(200)
  consent(@Req() request: AuthenticatedRequest) { return this.cashFlow.consent(request.user); }

  @Post('me/revoke')
  @HttpCode(200)
  revoke(@Req() request: AuthenticatedRequest) { return this.cashFlow.revoke(request.user); }

  @Post('me/synchronise')
  @HttpCode(200)
  synchronise(@Req() request: AuthenticatedRequest) { return this.cashFlow.synchronise(request.user); }

  @Post('me/months')
  enterManually(@Req() request: AuthenticatedRequest, @Body() dto: ManualMonthDto) { return this.cashFlow.enterManually(request.user, dto); }

  @Get('applications/:dossierId')
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('cashflow.read')
  forApplication(@Req() request: AuthenticatedRequest, @Param('dossierId', new ParseUUIDPipe()) dossierId: string) {
    return this.cashFlow.forApplication(request.user, dossierId);
  }
}
