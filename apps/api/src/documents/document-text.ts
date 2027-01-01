import path from 'node:path';
import { Worker } from 'node:worker_threads';

/** For a page read by OCR: the lowest confidence (0-100) among the figures of each line of its text. */
export type ScanConfidence = (number[] | null)[];
export type ReadFailure = 'ILLISIBLE' | 'TROP_DE_PAGES' | 'TROP_LONG' | 'TROP_LOURD' | 'TROP_DE_SCANS' | 'IMAGE_TROP_GRANDE' | 'SCAN_ILLISIBLE';
export type DocumentText = { pages: string[]; scans: ScanConfidence } | { failure: ReadFailure };

// Same relative place from src/ and from dist/: scripts/ is shipped in the image.
const WORKER = path.resolve(__dirname, '../../scripts/document-text-worker.mjs');
const LIMITS = { textMs: 15_000, ocrMs: 60_000, maxPages: 50, maxScans: 10, maxMemoryBytes: 600 * 1024 * 1024 };

/** A hostile file can only exhaust its own thread, which is stopped at the time or memory limit. */
export function readDocumentText(buffer: Buffer, limits: Partial<typeof LIMITS> = {}): Promise<DocumentText> {
  const { textMs, ocrMs, maxPages, maxScans, maxMemoryBytes } = { ...LIMITS, ...limits };
  return new Promise((resolve) => {
    const worker = new Worker(WORKER, {
      workerData: { bytes: new Uint8Array(buffer), maxPages, maxScans }, env: {}, resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const finish = (result: DocumentText) => {
      clearTimeout(timer);
      clearInterval(memory);
      resolve(result);
      void worker.terminate();
    };
    let timer = setTimeout(() => finish({ failure: 'TROP_LONG' }), textMs);
    // Decoded images live outside the heap that resourceLimits covers: a small file can unfold into gigabytes.
    const before = process.memoryUsage.rss();
    const memory = setInterval(() => { if (process.memoryUsage.rss() - before > maxMemoryBytes) finish({ failure: 'TROP_LOURD' }); }, 50);
    worker.on('message', (message: DocumentText | { ocr: true }) => {
      if (!('ocr' in message)) return finish(message);
      clearTimeout(timer);
      timer = setTimeout(() => finish({ failure: 'TROP_LONG' }), ocrMs);
    });
    worker.once('error', () => finish({ failure: 'ILLISIBLE' }));
    worker.once('exit', () => finish({ failure: 'ILLISIBLE' }));
  });
}
