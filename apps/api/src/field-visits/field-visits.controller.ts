import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireRoles } from '../common/decorators/roles.decorator';
import { ListVisitsDto, MAX_PHOTO_BYTES, PlanVisitDto, VisitPhotoDto, VisitReasonDto, VisitReportDto, VisitRevisionDto } from './dto/field-visit.dto';
import { FieldPhotosService } from './field-photos.service';
import { reportProblem } from './field-report-policy';
import { FieldVisitsRepository } from './field-visits.repository';

interface AuthenticatedRequest extends Request { user: AuthenticatedUser }

@ApiTags('field-visits')
@ApiBearerAuth()
@RequireRoles('DIRECTION_FODIP')
@RequirePermissions('impact.manage')
@Controller('field-visits')
export class FieldVisitsController {
  constructor(private readonly visits: FieldVisitsRepository, private readonly photos: FieldPhotosService) {}

  @Get()
  @RequireRoles('DIRECTION_FODIP', 'ANALYSTE', 'AUDITEUR')
  @RequirePermissions('impact.read')
  list(@Query() query: ListVisitsDto) { return this.visits.list(query); }

  @Get('choices')
  choices() { return this.visits.choices(); }

  @Get('mine')
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('visit.own.report')
  mine(@Req() request: AuthenticatedRequest) { return this.visits.mine(request.user.sub); }

  @Post()
  plan(@Req() request: AuthenticatedRequest, @Body() dto: PlanVisitDto) { return this.visits.plan(request.user.sub, dto); }

  @Post(':id/report')
  @HttpCode(200)
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('visit.own.report')
  report(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: VisitReportDto) {
    const problem = reportProblem(dto, new Date().toISOString().slice(0, 10));
    if (problem) throw new BadRequestException(problem);
    return this.photos.report(request.user.sub, id, dto);
  }

  @Post(':id/photos')
  @HttpCode(204)
  @RequireRoles('AGENT_FODIP')
  @RequirePermissions('visit.own.report')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  addPhoto(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: VisitPhotoDto, @UploadedFile() file?: Express.Multer.File) {
    return this.photos.add(request.user.sub, id, dto, file);
  }

  /** The Direction only, because a photo can show people: read-only roles see how many there are. */
  @Get('photos/:photoId')
  async photo(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response, @Param('photoId', new ParseUUIDPipe()) photoId: string) {
    const photo = await this.photos.read(request.user.sub, photoId);
    response.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(photo);
  }

  @Post(':id/validate')
  @HttpCode(200)
  validate(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: VisitRevisionDto) {
    return this.visits.validate(request.user.sub, id, dto.revision);
  }

  @Post(':id/return')
  @HttpCode(204)
  return(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: VisitReasonDto) {
    return this.visits.close(request.user.sub, id, dto.revision, dto.motif, 'A_CORRIGER');
  }

  @Post(':id/cancel')
  @HttpCode(204)
  cancel(@Req() request: AuthenticatedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: VisitReasonDto) {
    return this.visits.close(request.user.sub, id, dto.revision, dto.motif, 'ANNULEE');
  }
}
