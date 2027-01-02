/**
 * Deterministic reading of a document's text. The text is untrusted data: it is only matched against
 * fixed patterns, never interpreted, so a sentence addressed to a machine has no effect.
 * A result states what is written, never that the document is authentic or fraudulent.
 */
export const ENGINE_VERSION = 'regles-2+ocr-1';

// On 108 degraded synthetic scans, every well-formed wrong value had a figure below this confidence.
const CERTAIN_SCAN = 92;

export type FieldCode = 'RCCM' | 'NIF' | 'DATE_IMMATRICULATION' | 'CHIFFRE_AFFAIRES' | 'TOTAL_BILAN' | 'RESULTAT_NET';
export interface ReadField {
  code: FieldCode; valeur: string | null; page: number | null;
  confiance: 'ELEVEE' | 'MOYENNE' | 'FAIBLE' | 'ABSENTE'; formatValide: boolean;
  coherence: 'CONCORDE' | 'DIFFERENT' | 'NON_COMPARABLE';
  /** OCR: recognised on a scan. Never ELEVEE, and the agent must type it again to confirm it. */
  lecture: 'TEXTE' | 'OCR';
}
export interface KnownCompany { rccm: string | null; nif: string | null }

const EXPECTED: Record<string, FieldCode[]> = {
  RCCM: ['RCCM', 'NIF', 'DATE_IMMATRICULATION'],
  NIF: ['NIF', 'RCCM'],
  ETATS_FINANCIERS: ['NIF', 'CHIFFRE_AFFAIRES', 'TOTAL_BILAN', 'RESULTAT_NET'],
};

// After a colon anything is read; without one, only a figure: "-" alone can be a separator.
const amountAfter = (label: string) => new RegExp(`\\b${label}\\b\\s*(?:\\([^)\\d]{0,30}\\)\\s*)?[^:\\d(-]{0,40}(?::\\s*(\\S.{0,60})|([(-]?\\s*\\d.{0,60}))`, 'i');
const LABELS: Record<FieldCode, RegExp> = {
  RCCM: /\brccm\b\s*(?:n[°o]\s*)?[:-]?\s*(\S.{0,60})/i,
  NIF: /\bnif\b\s*(?:n[°o]\s*)?[:-]?\s*(\S.{0,40})/i,
  DATE_IMMATRICULATION: /\bdate d['’]immatriculation\b\s*:?\s*(\S.{0,30})/i,
  CHIFFRE_AFFAIRES: amountAfter("chiffre d['’]affaires"),
  TOTAL_BILAN: amountAfter('total (?:du |général du )?bilan'),
  RESULTAT_NET: amountAfter('résultat net'),
};

// A multiplier, often in a heading, changes every amount of the document by a factor of a thousand or more.
const SCALED = /(?:\ben|\()\s*(?:milliers|millions|milliards)\b/i;

const identifier = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

function readRccm(raw: string): string | null {
  return /(?:RCCM\/)?GN[./-][A-Z]{2,5}[./-]\d{4}[./-][A-Z][./-]\d{1,6}(?!\d)/i.exec(raw)?.[0].toUpperCase().replace(/^RCCM\//, '') ?? null;
}

function readNif(raw: string): string | null {
  const value = /^\d(?:[ .]?\d){8}(?![ .]?\d)/.exec(raw)?.[0].replace(/\D/g, '');
  return value ?? null;
}

function readDate(raw: string): string | null {
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/.exec(raw);
  const iso = match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}(?!\d)/.exec(raw)?.[0];
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** An exact decimal string. Another currency, or "in thousands", is not guessed: a person reads it. */
function readAmount(raw: string): string | null {
  const match = /^(\(|-)?(\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d{1,18})(?:,(\d{1,2}))?\s*(?:(\))\s*)?(?:GNF|FG)\b/i.exec(raw);
  if (!match || (match[1] === '(') !== Boolean(match[4])) return null;
  const digits = match[2].replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.length > 18 ? null : `${match[1] ? '-' : ''}${digits}.${(match[3] ?? '').padEnd(2, '0')}`;
}

const READERS: Record<FieldCode, (raw: string) => string | null> = {
  RCCM: readRccm, NIF: readNif, DATE_IMMATRICULATION: readDate,
  CHIFFRE_AFFAIRES: readAmount, TOTAL_BILAN: readAmount, RESULTAT_NET: readAmount,
};

/** The value a person types must respect the format a machine value must respect. */
export function normalizeFieldValue(code: FieldCode, raw: string): string | null {
  const value = raw.trim();
  const direct = READERS[code](value);
  if (direct || READERS[code] !== readAmount) return direct;
  return readAmount(`${value.replace(/^(-?\d+)\.(\d{1,2})$/, '$1,$2')} GNF`);
}

export function readFields(typeDocument: string, pages: string[], company: KnownCompany, scans: (number[] | null)[] = []): ReadField[] {
  const scaled = pages.some((text) => SCALED.test(text));
  return (EXPECTED[typeDocument] ?? ['RCCM', 'NIF']).map((code) => {
    const found: { valeur: string; page: number; valid: boolean; scan: number | null }[] = [];
    pages.forEach((text, index) => {
      for (const [row, line] of text.split(/\r?\n/).entries()) {
        const match = LABELS[code].exec(line);
        const raw = (match?.[1] ?? match?.[2])?.trim();
        if (!raw) continue;
        const value = scaled && READERS[code] === readAmount ? null : READERS[code](raw);
        found.push({ valeur: value ?? raw.slice(0, 60), page: index + 1, valid: value !== null, scan: scans[index] ? scans[index][row] ?? 0 : null });
      }
    });
    const valid = found.filter((item) => item.valid);
    const best = valid[0] ?? found[0];
    if (!best) return { code, valeur: null, page: null, confiance: 'ABSENTE', formatValide: false, coherence: 'NON_COMPARABLE', lecture: 'TEXTE' };
    const known = code === 'RCCM' ? company.rccm : code === 'NIF' ? company.nif : null;
    const several = new Set(valid.map((item) => item.valeur)).size > 1;
    return {
      code, valeur: best.valeur, page: best.page, formatValide: best.valid,
      // Two different values for one field: the document contradicts itself, a person must choose.
      confiance: !best.valid ? 'FAIBLE'
        : best.scan !== null ? (several || best.scan < CERTAIN_SCAN ? 'FAIBLE' : 'MOYENNE')
          : several ? 'MOYENNE' : 'ELEVEE',
      lecture: best.scan !== null ? 'OCR' : 'TEXTE',
      coherence: !known || !best.valid ? 'NON_COMPARABLE'
        : identifier(known).replace(/^RCCM/, '') === identifier(best.valeur) ? 'CONCORDE' : 'DIFFERENT',
    };
  });
}
