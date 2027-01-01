import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { cleanJpeg } from '../src/field-visits/clean-jpeg';
import { FieldPhotosService } from '../src/field-visits/field-photos.service';

const phone = readFileSync(path.join(__dirname, 'fixtures/photo-telephone.jpg'));
const DTO = { cle: '11111111-1111-4111-8111-111111111111', numero: 1 };
const file = (buffer: Buffer) => ({ buffer }) as Express.Multer.File;
const segment = (marker: number, content: string) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(content.length + 2, 2);
  return Buffer.concat([head, Buffer.from(content)]);
};

describe('Field photos', () => {
  it('drops the position, comments and anything added after the image, and keeps the image', () => {
    const marked = Buffer.concat([phone.subarray(0, 2), segment(0xe1, 'Exif\0\0GPS-9.53,-13.67'), segment(0xfe, 'Nom du client'), phone.subarray(2), Buffer.from('APERCU-CACHE')]);
    expect(phone.includes('Exif')).toBe(true);
    const cleaned = cleanJpeg(marked)!;
    for (const secret of ['Exif', 'GPS-9.53', 'Nom du client', 'APERCU-CACHE']) expect(cleaned.includes(secret)).toBe(false);
    expect(cleaned.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    expect(cleanJpeg(cleaned)).toEqual(cleaned);
    // The compressed data is untouched.
    const scan = phone.subarray(phone.lastIndexOf(Buffer.from([0xff, 0xda])), phone.lastIndexOf(Buffer.from([0xff, 0xd9])));
    expect(cleaned.includes(scan)).toBe(true);
  });

  it('refuses what is not a complete image of a reasonable size', () => {
    const huge = Buffer.from(phone);
    huge.writeUInt16BE(5000, huge.indexOf(Buffer.from([0xff, 0xc0])) + 5);
    for (const bad of [Buffer.alloc(0), Buffer.from('%PDF-1.7'), phone.subarray(0, 2), phone.subarray(0, phone.length - 200), huge]) expect(cleanJpeg(bad)).toBeNull();
  });

  const visits = { assertOpen: jest.fn(), addPhoto: jest.fn(), report: jest.fn(), discardUnsentPhotos: jest.fn(), photo: jest.fn(), recordPhotoView: jest.fn() };
  const storage = { upload: jest.fn(), delete: jest.fn().mockResolvedValue(undefined), download: jest.fn() };
  const clamav = { scan: jest.fn() };
  const service = new FieldPhotosService(visits as never, storage as never, clamav as never);
  beforeEach(() => { jest.clearAllMocks(); clamav.scan.mockResolvedValue({ scanned: false }); visits.addPhoto.mockResolvedValue(true); });

  it('stores only the cleaned image, and removes a copy that was not kept', async () => {
    await service.add('agent', 'visite', DTO, file(phone));
    expect(storage.upload.mock.calls[0][1].includes('Exif')).toBe(false);
    expect(storage.delete).not.toHaveBeenCalled();
    visits.addPhoto.mockResolvedValueOnce(false);
    await service.add('agent', 'visite', DTO, file(phone));
    visits.addPhoto.mockRejectedValueOnce(new ConflictException());
    await expect(service.add('agent', 'visite', DTO, file(phone))).rejects.toBeInstanceOf(ConflictException);
    expect(storage.delete).toHaveBeenCalledTimes(2);
  });

  it('stores nothing for an unreadable, infected or unchecked photo', async () => {
    await expect(service.add('agent', 'visite', DTO)).rejects.toBeInstanceOf(BadRequestException);
    clamav.scan.mockResolvedValueOnce({ scanned: true, infected: true });
    await expect(service.add('agent', 'visite', DTO, file(phone))).rejects.toBeInstanceOf(BadRequestException);
    clamav.scan.mockRejectedValueOnce(new Error('down'));
    await expect(service.add('agent', 'visite', DTO, file(phone))).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('removes the photos of abandoned attempts once the report is received', async () => {
    visits.report.mockResolvedValue({ revision: 1 });
    visits.discardUnsentPhotos.mockResolvedValue(['ancienne.jpg']);
    expect(await service.report('agent', 'visite', {} as never)).toEqual({ revision: 1 });
    expect(storage.delete).toHaveBeenCalledWith('ancienne.jpg');
  });

  it('traces each consultation and refuses an altered or unknown photo', async () => {
    const { createHash } = await import('node:crypto');
    visits.photo.mockResolvedValue({ visiteId: 'visite', storageKey: 'k', checksum: createHash('sha256').update(phone).digest('hex') });
    storage.download.mockResolvedValueOnce({ buffer: phone }).mockResolvedValueOnce({ buffer: Buffer.from('autre') });
    expect(await service.read('direction', 'photo')).toEqual(phone);
    expect(visits.recordPhotoView).toHaveBeenCalledWith('direction', 'visite', 'photo');
    await expect(service.read('direction', 'photo')).rejects.toBeInstanceOf(ConflictException);
    visits.photo.mockResolvedValue(null);
    await expect(service.read('direction', 'photo')).rejects.toBeInstanceOf(NotFoundException);
    expect(visits.recordPhotoView).toHaveBeenCalledTimes(1);
  });
});
