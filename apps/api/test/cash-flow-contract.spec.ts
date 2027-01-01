import { checkMonth, missingMonths, parseReport, shiftMonth } from '../src/cash-flow/cash-flow-contract';
import { createKoraConnector, syntheticKoraConnector } from '../src/cash-flow/kora-connector';

const NOW = new Date('2027-01-15T10:00:00Z');
const month = (values: object = {}) => ({ mois: '2026-12', soldeDebut: '100.10', encaissements: '50.20', decaissements: '200.35', soldeFin: '-50.05', complet: true, ...values });
const report = (values: object = {}) => ({ version: 1, devise: 'GNF', entreprise: 'e1', arreteAt: '2027-01-14T00:00:00Z', mois: [month()], ...values });

describe('Cash-flow contract', () => {
  it('accepts exact balances, overdraft included', () => {
    expect(checkMonth(month(), NOW)).toEqual(month());
    expect(checkMonth(month({ mois: '2027-01' }), NOW)?.complet).toBe(false);
  });

  it.each([
    ['a one-cent gap', { soldeFin: '-50.04' }], ['a float', { encaissements: 50.2 }], ['a negative receipt', { encaissements: '-50.20', soldeFin: '-150.45' }],
    ['a future month', { mois: '2027-02' }], ['an impossible month', { mois: '2026-13' }], ['three decimals', { soldeDebut: '100.101' }],
    ['a nominative detail', { operations: [{ client: 'Nom', montant: '1' }] }],
  ])('refuses %s', (_label, values) => {
    expect(checkMonth(month(values), NOW)).toBeNull();
  });

  it.each([
    ['another company', { entreprise: 'e2' }], ['another currency', { devise: 'EUR' }], ['another version', { version: 2 }], ['a future closing date', { arreteAt: '2027-02-01T00:00:00Z' }],
    ['an extra key', { compte: '0001' }], ['a duplicate month', { mois: [month(), month()] }], ['one wrong month among good ones', { mois: [month(), month({ mois: '2026-11', soldeFin: '0' })] }],
    ['balances that do not follow each other', { mois: [month({ mois: '2026-11' }), month()] }], ['too many months', { mois: Array.from({ length: 13 }, (_, index) => month({ mois: shiftMonth('2025-01', index * 2 - 20) })) }],
  ])('refuses a whole report with %s', (_label, values) => {
    expect(parseReport(report(values), 'e1', NOW)).toBeNull();
  });

  it('reads the synthetic connector, stable for one company and different for another', async () => {
    const first = parseReport(await syntheticKoraConnector.monthlyReport('e1', NOW), 'e1', NOW);
    expect(first?.mois.map((item) => item.mois)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(parseReport(await syntheticKoraConnector.monthlyReport('e1', NOW), 'e1', NOW)).toEqual(first);
    expect(parseReport(await syntheticKoraConnector.monthlyReport('e2', NOW), 'e2', NOW)).not.toEqual(first);
    expect(missingMonths(first!.mois, NOW)).toEqual([]);
    expect(missingMonths([{ mois: '2026-12', complet: true }, { mois: '2026-11', complet: false }], NOW)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
  });

  it('is disabled by default and refuses an unknown connector', () => {
    const config = (value?: string) => ({ get: () => value }) as never;
    expect(createKoraConnector(config())).toBeNull();
    expect(createKoraConnector(config('synthetic'))).toBe(syntheticKoraConnector);
    expect(() => createKoraConnector(config('kora'))).toThrow('Unsupported KORA_CONNECTOR');
  });
});
