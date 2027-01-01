// Reads the text of one document outside the API thread. The parent sets the time and heap limits.
// PDF text layer first; a page without text, a JPEG or a PNG goes through OCR, offline, in WebAssembly.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { extractImages, extractText, getDocumentProxy } from 'unpdf';

const MAX_PIXELS = 25_000_000;
// Below this page confidence most synthetic scans gave missing or wrong values: a person reads them.
const MIN_PAGE_CONFIDENCE = 85;
const require = createRequire(import.meta.url);

class Failure extends Error {}
const fail = (motif) => { throw new Failure(motif); };

/** Size and orientation from the header, before anything is decompressed. */
function imageHeader(bytes) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data[0] === 0x89 && data.length > 24) return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), orientation: 1 };
  let orientation = 1;
  for (let at = 2; at + 9 < data.length && data[at] === 0xff;) {
    const marker = data[at + 1];
    const length = data.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5), orientation };
    }
    if (marker === 0xe1) orientation = exifOrientation(data.subarray(at + 4, at + 2 + length)) ?? orientation;
    at += 2 + length;
  }
  return fail('ILLISIBLE');
}

/** A phone stores a portrait photo lying down, with this mark. */
function exifOrientation(segment) {
  const big = segment.indexOf(Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1]));
  const little = segment.indexOf(Buffer.from([0x12, 0x01, 3, 0, 1, 0, 0, 0]));
  const value = big >= 0 ? segment[big + 9] : little >= 0 ? segment[little + 8] : undefined;
  return value >= 1 && value <= 8 ? value : undefined;
}

let engine;
async function recognize(file, orientation = 1) {
  if (!engine) {
    const core = await require('tesseract.js-core/tesseract-core-simd-lstm.js')({ print() {}, printErr() {} });
    const model = require.resolve('@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz');
    core.FS.writeFile('fra.traineddata', gunzipSync(readFileSync(model)));
    const api = new core.TessBaseAPI();
    if (api.Init('.', 'fra', 1) !== 0) fail('ILLISIBLE');
    engine = { core, api };
  }
  engine.core.FS.writeFile('/input', file);
  if (engine.api.SetImageFile(orientation, 0) !== 0) fail('ILLISIBLE');
  engine.api.Recognize(null);
  const lines = new Map();
  for (const row of engine.api.GetTSVText(0).split('\n')) {
    const cells = row.split('\t');
    if (cells[0] !== '5' || !cells[11]?.trim()) continue;
    const key = cells.slice(1, 5).join();
    const line = lines.get(key) ?? { words: [], confidence: 100 };
    line.words.push(cells[11]);
    if (/\d/.test(cells[11])) line.confidence = Math.min(line.confidence, Number(cells[10]));
    lines.set(key, line);
  }
  if (lines.size && engine.api.MeanTextConf() < MIN_PAGE_CONFIDENCE) fail('SCAN_ILLISIBLE');
  return [...lines.values()].map((line) => ({ text: line.words.join(' '), confidence: Math.floor(line.confidence) }));
}

/** RGBA pixels on white paper, as a grey PGM file. */
function toGrey({ data, width, height }) {
  const header = Buffer.from(`P5\n${width} ${height}\n255\n`);
  const file = Buffer.allocUnsafe(header.length + width * height);
  header.copy(file);
  for (let pixel = 0, at = header.length; at < file.length; pixel += 4, at += 1) {
    const grey = 0.299 * data[pixel] + 0.587 * data[pixel + 1] + 0.114 * data[pixel + 2];
    file[at] = 255 - ((255 - grey) * data[pixel + 3]) / 255;
  }
  return file;
}

async function readPdf(bytes) {
  // The parser takes ownership of the bytes it receives: each opening gets a copy.
  const pdf = await getDocumentProxy(bytes.slice(), { isEvalSupported: false, verbosity: 0 });
  if (pdf.numPages > workerData.maxPages) fail('TROP_DE_PAGES');
  const pages = (await extractText(pdf, { mergePages: false })).text;
  const empty = pages.flatMap((text, index) => (text.trim() ? [] : [index]));
  const scans = pages.map(() => null);
  if (!empty.length) return { pages, scans };

  parentPort.postMessage({ ocr: true });
  // An oversized image is an error here, never a page silently skipped.
  const strict = await getDocumentProxy(bytes.slice(), { isEvalSupported: false, verbosity: 0, maxImageSize: MAX_PIXELS, stopAtErrors: true });
  for (const index of empty) {
    const images = (await extractImages(strict, index + 1)).filter((image) => image.width >= 300 && image.height >= 50);
    if (!images.length) continue;
    if (scans.filter(Boolean).length === workerData.maxScans) fail('TROP_DE_SCANS');
    const lines = [];
    for (const image of images) lines.push(...await recognize(toGrey(image)));
    pages[index] = lines.map((line) => line.text).join('\n');
    scans[index] = lines.map((line) => line.confidence);
  }
  return { pages, scans };
}

async function readImage(bytes) {
  const { width, height, orientation } = imageHeader(bytes);
  if (!width || !height) fail('ILLISIBLE');
  if (width * height > MAX_PIXELS) fail('IMAGE_TROP_GRANDE');
  parentPort.postMessage({ ocr: true });
  const lines = await recognize(bytes, orientation);
  return { pages: [lines.map((line) => line.text).join('\n')], scans: [lines.map((line) => line.confidence)] };
}

try {
  const bytes = new Uint8Array(workerData.bytes);
  const isPdf = Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';
  parentPort.postMessage(await (isPdf ? readPdf(bytes) : readImage(bytes)));
} catch (error) {
  // The parser message can quote the document: only the fact is reported.
  parentPort.postMessage({ failure: error instanceof Failure ? error.message : 'ILLISIBLE' });
}
