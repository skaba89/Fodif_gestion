// Measures the production reading code (compiled document-text + document-fields) on a synthetic corpus.
//   pnpm --filter @fodip/api build && node scripts/ocr-bench.mjs [--seed 2027] [--variants 2] [--out tmp/ocr-bench]
// One document at a time, like the API. Needs Python 3 with Pillow to draw the scans.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
// Node 24 runs this test helper without a build: the same PDF bytes as in the unit tests.
import { scannedPdf, syntheticPdf } from '../apps/api/test/synthetic-pdf.ts';

const MAX_TOTAL_MS = 180_000;
const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { readDocumentText } = require(path.join(root, 'apps/api/dist/documents/document-text.js'));
const { readFields, ENGINE_VERSION } = require(path.join(root, 'apps/api/dist/documents/document-fields.js'));

const { values: options } = parseArgs({ options: { seed: { type: 'string', default: '2027' }, variants: { type: 'string', default: '2' }, out: { type: 'string', default: path.join(root, 'tmp/ocr-bench') } } });
const variants = Number(options.variants);
if (!Number.isSafeInteger(variants) || variants < 1 || variants > 10 || !/^\d{1,9}$/.test(options.seed)) throw new Error('--seed: 0 to 999999999, --variants: 1 to 10');

const round = (value, digits = 0) => Number(value.toFixed(digits));
const percentile = (values, rank) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * rank) - 1)] ?? null;
const ratio = (part, total) => (total ? round(part / total, 4) : null);

/** `truth` null: the document holds no acceptable value, so the right answer is to propose nothing. */
function score(rows) {
  const proposed = rows.filter((row) => row.value !== null);
  const present = rows.filter((row) => row.truth !== null);
  const exact = proposed.filter((row) => row.value === row.truth).length;
  const wrong = proposed.filter((row) => row.value !== row.truth);
  return {
    champs: rows.length, presents: present.length, proposes: proposed.length, justes: exact,
    precision: ratio(exact, proposed.length), rappel: ratio(exact, present.length),
    couverture: ratio(present.filter((row) => row.value !== null).length, present.length),
    abstention: ratio(rows.length - proposed.length, rows.length),
    fauxBienFormes: wrong.length,
    // The dangerous ones: wrong, well formed, and not flagged as doubtful to the agent.
    fauxNonSignales: wrong.filter((row) => row.confidence !== 'FAIBLE').length,
  };
}
const grouped = (rows, key) => Object.fromEntries([...new Set(rows.map((row) => row[key]))].map((name) => [name, score(rows.filter((row) => row[key] === name))]));

async function run(folder) {
  const python = spawnSync('python3', [path.join(root, 'scripts/ocr-corpus.py'), folder, options.seed, String(variants)], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 60_000 });
  if (python.status !== 0) throw new Error('corpus generation failed (Python 3, Pillow, Liberation and DejaVu fonts are required)');
  const cases = JSON.parse(readFileSync(path.join(folder, 'corpus.json'), 'utf8')).map((entry) => {
    const image = entry.image && readFileSync(path.join(folder, entry.image));
    return { ...entry, bytes: !image ? syntheticPdf([entry.lines]) : entry.condition === 'scan-pdf' ? scannedPdf(image, ...entry.size) : image };
  });
  const corpus = createHash('sha256');
  for (const entry of cases) corpus.update(entry.id).update(JSON.stringify(entry.truth)).update(entry.bytes);

  const startedAt = Date.now();
  const baseline = process.memoryUsage.rss();
  let peak = baseline;
  const memory = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()); }, 20);
  const documents = [];
  const rows = [];
  for (const entry of cases) {
    if (Date.now() - startedAt > MAX_TOTAL_MS) break;
    const cpu = process.cpuUsage();
    const from = performance.now();
    const text = await readDocumentText(entry.bytes);
    const fields = 'failure' in text ? [] : readFields(entry.type, text.pages, { rccm: null, nif: null }, text.scans);
    const ms = performance.now() - from;
    const used = process.cpuUsage(cpu);
    // Same conclusion as DocumentAnalysisService: no text at all goes to a person.
    const failure = text.failure ?? (text.pages.some((page) => page.trim()) ? null : 'SCAN_SANS_TEXTE');
    documents.push({ id: entry.id, condition: entry.condition, ocr: Boolean(entry.image), ms: round(ms), cpuMs: round((used.user + used.system) / 1000), failure });
    for (const [code, truth] of Object.entries(entry.truth)) {
      const field = fields.find((item) => item.code === code);
      rows.push({ id: entry.id, condition: entry.condition, champ: code, source: entry.image ? 'OCR' : 'TEXTE', truth, value: field?.formatValide ? field.valeur : null, confidence: field?.confiance ?? null });
    }
  }
  clearInterval(memory);
  const cost = (list) => ({ documents: list.length, manuels: list.filter((item) => item.failure).length, p50Ms: percentile(list.map((item) => item.ms), 0.5), p95Ms: percentile(list.map((item) => item.ms), 0.95), maxMs: Math.max(...list.map((item) => item.ms)), cpuP50Ms: percentile(list.map((item) => item.cpuMs), 0.5), cpuP95Ms: percentile(list.map((item) => item.cpuMs), 0.95) });
  const scans = rows.filter((row) => row.source === 'OCR');
  const texts = rows.filter((row) => row.source === 'TEXTE');
  return {
    date: new Date().toISOString(), moteur: ENGINE_VERSION, graine: Number(options.seed), variantes: variants, corpusSha256: corpus.digest('hex'),
    machine: { cpu: os.cpus()[0]?.model, coeurs: os.cpus().length, node: process.version, plateforme: `${os.platform()} ${os.arch()}` },
    complet: documents.length === cases.length, prevus: cases.length, dureeTotaleMs: Date.now() - startedAt,
    memoireMio: { depart: round(baseline / 2 ** 20), pic: round(peak / 2 ** 20), hausse: round((peak - baseline) / 2 ** 20) },
    cout: { TEXTE: cost(documents.filter((item) => !item.ocr)), OCR: cost(documents.filter((item) => item.ocr)) },
    global: { TEXTE: score(texts), OCR: score(scans) },
    parChamp: { TEXTE: grouped(texts, 'champ'), OCR: grouped(scans, 'champ') },
    parCondition: grouped(rows, 'condition'), parConfianceOcr: grouped(scans.filter((row) => row.value !== null), 'confidence'),
    erreurs: rows.filter((row) => row.value !== null && row.value !== row.truth), documents, lignes: rows,
  };
}

function markdown(report) {
  const percent = (value) => (value === null ? '-' : `${(value * 100).toFixed(1).replace('.', ',')} %`);
  const table = (title, groups) => [`| ${title} | Champs | Présents | Proposés | Précision | Rappel | Couverture | Abstention | Faux bien formés | dont non signalés |`, '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(groups).map(([name, item]) => `| ${name} | ${item.champs} | ${item.presents} | ${item.proposes} | ${percent(item.precision)} | ${percent(item.rappel)} | ${percent(item.couverture)} | ${percent(item.abstention)} | ${item.fauxBienFormes} | ${item.fauxNonSignales} |`), ''];
  return [`# Mesure de lecture - ${report.date}`, '',
    `Corpus synthétique, graine ${report.graine}, ${report.documents.length}/${report.prevus} documents, SHA-256 \`${report.corpusSha256}\`. Moteur \`${report.moteur}\`.`, '',
    ...table('Source', report.global), ...table('Champ (OCR)', report.parChamp.OCR), ...table('Champ (PDF texte)', report.parChamp.TEXTE),
    ...table('Condition', report.parCondition), ...table('Confiance affichée (OCR)', report.parConfianceOcr),
    '| Coût | Documents | Lecture manuelle | p50 | p95 | Max | CPU p50 | CPU p95 |', '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(report.cout).map(([name, item]) => `| ${name} | ${item.documents} | ${item.manuels} | ${item.p50Ms} ms | ${item.p95Ms} ms | ${item.maxMs} ms | ${item.cpuP50Ms} ms | ${item.cpuP95Ms} ms |`), '',
    `Mémoire du processus : ${report.memoireMio.depart} Mio au départ, ${report.memoireMio.pic} Mio au pic. Durée : ${round(report.dureeTotaleMs / 1000, 1)} s. ${report.machine.cpu}, ${report.machine.coeurs} cœurs, Node ${report.machine.node}.`, ''].join('\n');
}

const folder = mkdtempSync(path.join(os.tmpdir(), 'ocr-bench-'));
try {
  const report = await run(folder);
  mkdirSync(options.out, { recursive: true });
  writeFileSync(path.join(options.out, 'ocr-bench.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(options.out, 'ocr-bench.md'), markdown(report));
  console.log(markdown(report));
  if (!report.complet) { console.error('INCOMPLET : limite de temps atteinte'); process.exitCode = 1; }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
