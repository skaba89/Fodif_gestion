import path from 'node:path';
import { Worker } from 'node:worker_threads';

export type PdfText = { pages: string[] } | { failure: 'ILLISIBLE' | 'TROP_DE_PAGES' | 'TROP_LONG' };

// Same relative place from src/ and from dist/: scripts/ is shipped in the image.
const WORKER = path.resolve(__dirname, '../../scripts/pdf-text-worker.mjs');

/** A hostile PDF can only exhaust its own thread, which is stopped at the time or memory limit. */
export function readPdfText(buffer: Buffer, timeoutMs = 15_000, maxPages = 50): Promise<PdfText> {
  return new Promise((resolve) => {
    const worker = new Worker(WORKER, {
      workerData: { bytes: new Uint8Array(buffer), maxPages }, env: {}, resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const finish = (result: PdfText) => {
      clearTimeout(timer);
      resolve(result);
      void worker.terminate();
    };
    const timer = setTimeout(() => finish({ failure: 'TROP_LONG' }), timeoutMs);
    worker.once('message', finish);
    worker.once('error', () => finish({ failure: 'ILLISIBLE' }));
    worker.once('exit', () => finish({ failure: 'ILLISIBLE' }));
  });
}
