import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { VisitReportDto } from '../src/field-visits/dto/field-visit.dto';
import { reportProblem } from '../src/field-visits/field-report-policy';

const report = (values: object = {}) => plainToInstance(VisitReportDto, {
  cle: '11111111-1111-4111-8111-111111111111', revision: 0, dateVisite: '2026-06-10', periode: '2026-05-31', consentement: true,
  nombreEmployes: 12, emploisFemmes: 5, preuveEmploi: 'CONSTAT', ...values,
});

describe('Field report policy', () => {
  it('accepts a proven report, and a zero that was really measured', () => {
    expect(reportProblem(report(), '2026-06-10')).toBeNull();
    expect(reportProblem(report({ nombreEmployes: 0, emploisFemmes: 0 }), '2026-06-10')).toBeNull();
  });

  it.each([
    [{ dateVisite: '2026-06-11' }, 'futur'],
    [{ periode: '2026-06-11' }, 'précéder'],
    [{ emploisFemmes: 13 }, 'femmes'],
    [{ nombreEmployes: undefined }, 'femmes'],
    [{ preuveEmploi: undefined }, 'preuve pour les emplois'],
    [{ chiffreAffaires: '0' }, 'chiffre d’affaires'],
    [{ preuveProduction: 'DECLARATION' }, 'sans valeur'],
    [{ nombreEmployes: undefined, emploisFemmes: undefined, preuveEmploi: undefined }, 'au moins un'],
  ])('refuses %o', (values, reason) => {
    expect(reportProblem(report(values), '2026-06-10')).toContain(reason);
  });

  it('requires the consent, real dates and exact amounts', () => {
    const errors = (values: object) => validateSync(report(values)).map((error) => error.property).sort();
    expect(errors({ chiffreAffaires: '999999999999999.99', preuveCa: 'DOCUMENT_VU' })).toEqual([]);
    expect(errors({ consentement: false, periode: '2026-02-30', chiffreAffaires: '1e9', productionLocale: 5, emploisCrees: 1.5, cle: 'x' }))
      .toEqual(['chiffreAffaires', 'cle', 'consentement', 'emploisCrees', 'periode', 'productionLocale']);
  });
});
