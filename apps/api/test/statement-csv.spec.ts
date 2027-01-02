import { parseStatement, STATEMENT_HEADER } from '../src/reconciliations/statement-csv';

const parse = (...rows: string[]) => parseStatement([STATEMENT_HEADER, ...rows].join('\n'), '2027-01-01');
const errors = (...rows: string[]) => {
  const result = parse(...rows);
  return result.ok ? [] : result.errors;
};

describe('Bank statement CSV', () => {
  it('reads exact amounts, quoted labels, a BOM and Windows line endings', () => {
    const content = `\uFEFF${STATEMENT_HEADER}\r\nA-1;2026-12-01;2026-12-02;debit;0,10;"Virement ; dit ""urgent"""\r\nA-2;2026-12-01;;DEBIT;0.20;\r\nA-3;2026-12-31;;CREDIT;9007199254740.99;\r\n\r\n`;
    expect(parseStatement(content, '2027-01-01')).toEqual({
      ok: true, totalDebit: '0.30', totalCredit: '9007199254740.99',
      lines: [
        { reference: 'A-1', dateOperation: '2026-12-01', dateValeur: '2026-12-02', sens: 'DEBIT', montant: '0.10', libelle: 'Virement ; dit "urgent"' },
        { reference: 'A-2', dateOperation: '2026-12-01', dateValeur: null, sens: 'DEBIT', montant: '0.20', libelle: null },
        { reference: 'A-3', dateOperation: '2026-12-31', dateValeur: null, sens: 'CREDIT', montant: '9007199254740.99', libelle: null },
      ],
    });
  });

  it.each(['0', '-5', '1 500', '1.500.000', '1,234', '1e6', '', 'abc', '10000000000000.01', '99999999999999'])('refuses the amount "%s"', (amount) => {
    expect(errors(`A-1;2026-12-01;;DEBIT;${amount};`)[0]).toContain('montant invalide');
  });

  it('refuses invalid or future dates, unknown directions, unreadable characters and broken rows', () => {
    expect(errors('A-1;2026-02-30;;DEBIT;1;')[0]).toContain('date d’opération invalide');
    expect(errors('A-1;01/12/2026;;DEBIT;1;')[0]).toContain('date d’opération invalide');
    expect(errors('A-1;2027-01-02;;DEBIT;1;')[0]).toContain('futur');
    expect(errors('A-1;2026-12-01;2026-13-01;DEBIT;1;')[0]).toContain('date de valeur invalide');
    expect(errors('A-1;2026-12-01;;RETRAIT;1;')[0]).toContain('sens attendu');
    expect(errors('A-1;2026-12-01;;DEBIT;1;D\uFFFDbit')[0]).toContain('UTF-8');
    expect(errors('A-1;2026-12-01;DEBIT;1')[0]).toContain('6 colonnes');
    expect(errors('A-1;2026-12-01;;DEBIT;1;"ouvert')[0]).toContain('6 colonnes');
  });

  it.each([
    ['plain spaces', '1 500 000'], ['no-break spaces', '1\u00A0500\u00A0000'], ['narrow no-break spaces', '1\u202F500\u202F000'], ['apostrophes', "1'500'000"],
    ['English separators', '1,500,000.00'], ['continental separators', '1.500.000,00'], ['a currency code', '1500000 EUR'], ['a currency sign', '€1500000'],
    ['a plus sign', '+1500000'], ['a formula', '=1500000'], ['a quoted formula', '"=SUM(A1:A2)"'],
  ])('refuses an amount with %s instead of guessing it', (_label, amount) => {
    expect(errors(`A-1;2026-12-01;;DEBIT;${amount};`)[0]).toContain('montant invalide');
  });

  it.each([
    ['a missing column', 'reference;date_operation;sens;montant;libelle'], ['a currency column', `${STATEMENT_HEADER};devise`],
    ['another order', 'date_operation;reference;date_valeur;sens;montant;libelle'], ['commas', STATEMENT_HEADER.replace(/;/g, ',')], ['no header', 'A-1;2026-12-01;;DEBIT;1;'],
  ])('refuses a file with %s', (_label, header) => {
    expect(parseStatement(`${header}\nA-1;2026-12-01;;DEBIT;1;`)).toEqual({ ok: false, errors: [`La première ligne doit être : ${STATEMENT_HEADER}`] });
  });

  it('refuses a row with one more column, and a swapped one', () => {
    expect(errors('A-1;2026-12-01;;DEBIT;1;;EUR')[0]).toContain('6 colonnes');
    expect(errors('2026-12-01;A-1;;DEBIT;1;')[0]).toContain('date d’opération invalide');
  });

  // Same decoding as the browser: File.text() reads bytes as UTF-8.
  it.each([['Latin-1', [0xe9]], ['Windows-1252', [0x80]], ['Windows-1252 quotes', [0x93, 0x94]]])('refuses a %s file instead of storing a damaged label', (_label, bytes) => {
    const file = Buffer.concat([Buffer.from(`${STATEMENT_HEADER}\r\nA-1;2026-12-01;;DEBIT;1;D`), Buffer.from(bytes), Buffer.from('bit\r\n')]);
    const result = parseStatement(new TextDecoder('utf-8').decode(file), '2027-01-01');
    expect(result).toEqual({ ok: false, errors: ['Ligne 2 : caractères illisibles, enregistrez le fichier en UTF-8.'] });
    expect(parseStatement(new TextDecoder('utf-8').decode(Buffer.from(`\uFEFF${STATEMENT_HEADER}\nA-1;2026-12-01;;DEBIT;1;é`, 'utf16le'))).ok).toBe(false);
  });

  it.each(['=HYPERLINK("http://x")', '@SUM(1)', '=1+1'])('refuses the spreadsheet formula %s in a reference or a label', (formula) => {
    const quoted = `"${formula.replace(/"/g, '""')}"`;
    expect(errors(`${quoted};2026-12-01;;DEBIT;1;`)[0]).toContain('formule de tableur');
    expect(errors(`A-1;2026-12-01;;DEBIT;1;${quoted}`)[0]).toContain('formule de tableur');
  });

  it('keeps an ordinary label that starts with a sign', () => {
    const result = parse('A-1;2026-12-01;;DEBIT;1;- Frais de dossier', 'A-2;2026-12-01;;DEBIT;1;+224 appel');
    expect(result.ok && result.lines.map((line) => line.libelle)).toEqual(['- Frais de dossier', '+224 appel']);
  });

  it('refuses the whole file for one bad line and names every line', () => {
    expect(errors('A-1;2026-12-01;;DEBIT;1;', 'A-1;2026-12-01;;DEBIT;1;', ';2026-12-01;;DEBIT;1;')).toEqual([
      'Ligne 3 : référence déjà présente à la ligne 2.', 'Ligne 4 : référence absente ou trop longue.',
    ]);
  });

  it('refuses another layout, an empty statement and an oversized one', () => {
    expect(parseStatement('date;montant\n2026-12-01;1').ok).toBe(false);
    expect(errors()).toEqual(['Le fichier ne contient aucun mouvement.']);
    expect(errors(...Array.from({ length: 501 }, (_, index) => `A-${index};2026-12-01;;DEBIT;1;`))).toEqual(['Le fichier dépasse 500 mouvements.']);
    expect(errors(...Array.from({ length: 30 }, () => 'x'))).toHaveLength(21);
  });
});
