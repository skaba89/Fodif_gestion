// Reads the text layer of one PDF, outside the API thread. The parent sets the memory and time limits.
import { parentPort, workerData } from 'node:worker_threads';
import { extractText, getDocumentProxy } from 'unpdf';

try {
  const pdf = await getDocumentProxy(new Uint8Array(workerData.bytes), { isEvalSupported: false, verbosity: 0 });
  if (pdf.numPages > workerData.maxPages) parentPort.postMessage({ failure: 'TROP_DE_PAGES' });
  else parentPort.postMessage({ pages: (await extractText(pdf, { mergePages: false })).text });
} catch {
  // The parser message can quote the document: only the fact is reported.
  parentPort.postMessage({ failure: 'ILLISIBLE' });
}
