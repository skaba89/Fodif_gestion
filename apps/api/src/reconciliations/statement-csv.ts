import { MAX_AMOUNT, addMoney, compareMoney } from '../money';

/** Version stored with each import: a new layout is a new name, never a change to this one. */
export const STATEMENT_FORMAT = 'FODIP-CSV-V1';
export const STATEMENT_HEADER = 'reference;date_operation;date_valeur;sens;montant;libelle';
const MAX_LINES = 500;
const MAX_ERRORS = 20;

export interface StatementLine {
  reference: string;
  dateOperation: string;
  dateValeur: string | null;
  sens: 'DEBIT' | 'CREDIT';
  /** Exact decimal, never a JavaScript number. */
  montant: string;
  libelle: string | null;
}

export type ParsedStatement =
  | { ok: true; lines: StatementLine[]; totalDebit: string; totalCredit: string }
  | { ok: false; errors: string[] };

/** One field per `;`, optionally quoted; null when the quoting is broken. */
function splitLine(line: string): string[] | null {
  const fields: string[] = [];
  let rest = line;
  for (;;) {
    const match = /^(?:"((?:[^"]|"")*)"|([^";]*))(;|$)/.exec(rest);
    if (!match) return null;
    fields.push((match[1] !== undefined ? match[1].replace(/""/g, '"') : match[2]).trim());
    if (!match[3]) return fields;
    rest = rest.slice(match[0].length);
  }
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** The whole file is accepted or refused: a partial statement would look complete. */
export function parseStatement(content: string, today = new Date().toISOString().slice(0, 10)): ParsedStatement {
  const rows = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  while (rows.length && !rows[rows.length - 1].trim()) rows.pop();
  if (rows[0]?.trim().toLowerCase() !== STATEMENT_HEADER) {
    return { ok: false, errors: [`La première ligne doit être : ${STATEMENT_HEADER}`] };
  }
  if (rows.length < 2) return { ok: false, errors: ['Le fichier ne contient aucun mouvement.'] };
  if (rows.length - 1 > MAX_LINES) return { ok: false, errors: [`Le fichier dépasse ${MAX_LINES} mouvements.`] };

  const lines: StatementLine[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  rows.slice(1).forEach((row, index) => {
    const number = index + 2;
    const fields = splitLine(row);
    if (!fields || fields.length !== 6) {
      errors.push(`Ligne ${number} : 6 colonnes séparées par « ; » sont attendues.`);
      return;
    }
    const [reference, dateOperation, dateValeur, rawDirection, rawAmount, libelle] = fields;
    const problems: string[] = [];
    if (row.includes('\uFFFD') || row.includes('\0')) problems.push('caractères illisibles, enregistrez le fichier en UTF-8');
    if (!reference || reference.length > 255) problems.push('référence absente ou trop longue');
    else if (seen.has(reference)) problems.push(`référence déjà présente à la ligne ${seen.get(reference)}`);
    else seen.set(reference, number);
    if (!isDate(dateOperation)) problems.push('date d’opération invalide (AAAA-MM-JJ)');
    else if (dateOperation > today) problems.push('date d’opération dans le futur');
    if (dateValeur && !isDate(dateValeur)) problems.push('date de valeur invalide (AAAA-MM-JJ)');
    const sens = rawDirection.toUpperCase();
    if (sens !== 'DEBIT' && sens !== 'CREDIT') problems.push('sens attendu : DEBIT ou CREDIT');
    const montant = rawAmount.replace(',', '.');
    if (!/^\d{1,14}(\.\d{1,2})?$/.test(montant) || compareMoney(montant, 0) <= 0 || compareMoney(montant, MAX_AMOUNT) > 0) {
      problems.push('montant invalide (positif, sans séparateur de milliers, 2 décimales au plus)');
    }
    // Text only: a label such as "- Frais" stays valid, so any future CSV export must still neutralise its cells.
    if (/^[=@]/.test(reference) || /^[=@]/.test(libelle)) problems.push('formule de tableur refusée dans la référence ou le libellé');
    if (libelle.length > 1000) problems.push('libellé trop long');
    if (problems.length) errors.push(`Ligne ${number} : ${problems.join(' ; ')}.`);
    else {
      lines.push({
        reference, dateOperation, dateValeur: dateValeur || null, sens: sens as StatementLine['sens'],
        montant: addMoney(montant), libelle: libelle || null,
      });
    }
  });
  if (errors.length) {
    const hidden = errors.length - MAX_ERRORS;
    return { ok: false, errors: hidden > 0 ? [...errors.slice(0, MAX_ERRORS), `… et ${hidden} autres lignes en erreur.`] : errors };
  }
  const total = (sens: StatementLine['sens']) => addMoney(...lines.filter((line) => line.sens === sens).map((line) => line.montant));
  return { ok: true, lines, totalDebit: total('DEBIT'), totalCredit: total('CREDIT') };
}
