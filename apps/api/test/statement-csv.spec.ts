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
