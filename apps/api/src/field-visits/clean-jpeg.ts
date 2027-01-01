/** Segments needed to draw the image. Everything else (EXIF, GPS position, maker notes, comments) is dropped. */
const DRAWING = new Set([0xc0, 0xc1, 0xc2, 0xc4, 0xda, 0xdb, 0xdd, 0xe0, 0xee]);
const MAX_SIDE = 4096;

/** Rebuilds a JPEG from its drawing segments only, or returns null when it is not a plain, complete JPEG. */
export function cleanJpeg(source: Buffer): Buffer | null {
  if (source.length < 4 || source.readUInt16BE(0) !== 0xffd8) return null;
  const kept = [source.subarray(0, 2)];
  let sized = false;
  let at = 2;
  while (at + 4 <= source.length) {
    if (source[at] !== 0xff) return null;
    const marker = source[at + 1];
    if (marker === 0xff) { at += 1; continue; }
    const end = at + 2 + source.readUInt16BE(at + 2);
    if (marker === 0xd9 || end > source.length || end < at + 4) break;
    if (marker >= 0xc0 && marker <= 0xc2) {
      if (end < at + 9) return null;
      const [height, width] = [source.readUInt16BE(at + 5), source.readUInt16BE(at + 7)];
      if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) return null;
      sized = true;
    }
    let next = end;
    if (marker === 0xda) {
      // Compressed data: ends at the next marker other than a stuffed zero or a restart.
      while (next + 1 < source.length && !(source[next] === 0xff && source[next + 1] !== 0 && !(source[next + 1] >= 0xd0 && source[next + 1] <= 0xd7))) next += 1;
    }
    if (DRAWING.has(marker)) kept.push(source.subarray(at, next));
    at = next;
    // Nothing after the end of the image is copied: phones append previews and data there.
    if (source[at] === 0xff && source[at + 1] === 0xd9) {
      return sized && marker === 0xda ? Buffer.concat([...kept, source.subarray(at, at + 2)]) : null;
    }
  }
  return null;
}
