import { createHash, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ClamAvService } from '../documents/clamav.service';
import { DocumentStorageService } from '../documents/document-storage.service';
import { cleanJpeg } from './clean-jpeg';
import { VisitPhotoDto, VisitReportDto } from './dto/field-visit.dto';
import { FieldVisitsRepository } from './field-visits.repository';

const sha256 = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');

@Injectable()
export class FieldPhotosService {
  constructor(
    private readonly visits: FieldVisitsRepository,
    private readonly storage: DocumentStorageService,
    private readonly clamav: ClamAvService,
  ) {}

  /** The same photo sent again changes nothing. */
  async add(agentId: string, visitId: string, dto: VisitPhotoDto, file?: Express.Multer.File): Promise<void> {
    const photo = file && cleanJpeg(file.buffer);
    if (!photo) throw new BadRequestException('Cette photo n’est pas une image JPEG lisible');
    await this.visits.assertOpen(agentId, visitId);
    const scan = await this.clamav.scan(photo).catch(() => { throw new ServiceUnavailableException('L’antivirus est indisponible : réessayez plus tard'); });
    if (scan.scanned && scan.infected) throw new BadRequestException('L’antivirus a refusé cette photo');

    const checksum = sha256(photo);
    const storageKey = `field-visits/${visitId}/${randomUUID()}.jpg`;
    await this.storage.upload(storageKey, photo, 'image/jpeg', checksum);
    let stored = false;
    try {
      stored = await this.visits.addPhoto(agentId, visitId, { ...dto, storageKey, checksum });
    } finally {
      if (!stored) await this.storage.delete(storageKey).catch(() => undefined);
    }
  }

  async report(agentId: string, visitId: string, dto: VisitReportDto) {
    const result = await this.visits.report(agentId, visitId, dto);
    // Photos of abandoned attempts are not kept.
    for (const key of await this.visits.discardUnsentPhotos(visitId)) await this.storage.delete(key).catch(() => undefined);
    return result;
  }

  async read(userId: string, photoId: string): Promise<Buffer> {
    const photo = await this.visits.photo(photoId);
    if (!photo) throw new NotFoundException('Photo introuvable');
    const { buffer } = await this.storage.download(photo.storageKey);
    if (sha256(buffer) !== photo.checksum) throw new ConflictException('La photo a changé depuis son envoi : elle ne peut pas servir de preuve');
    await this.visits.recordPhotoView(userId, photo.visiteId, photoId);
    return buffer;
  }
}
