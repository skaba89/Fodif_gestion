import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DashboardQueryDto } from '../src/analytics/dto/dashboard-query.dto';
import { IndicatorDetailQueryDto } from '../src/analytics/dto/indicator-query.dto';
import { buildIndicators, csvCell, INDICATOR_CODES } from '../src/analytics/indicator-contract';

describe('Indicator contract', () => {
  it('keeps exact amounts and states both terms of each rate', () => {
    const { indicateurs, taux } = buildIndicators([
      { indicateur: 'ACCORDE', nombre: 1, montant: '999999999999999999.99' }, { indicateur: 'REFUSE', nombre: 2, montant: '5.00' },
      { indicateur: 'ECHU', nombre: 2, montant: '300.00' }, { indicateur: 'ECHU_REGLE', nombre: 2, montant: '200.00' },
    ]);
    expect(indicateurs.map((item) => item.code)).toEqual(INDICATOR_CODES);
    expect(indicateurs.find((item) => item.code === 'ACCORDE')?.montant).toBe('999999999999999999.99');
    expect(indicateurs.find((item) => item.code === 'DECAISSE')).toMatchObject({ montant: '0.00', nombre: 0 });
    expect(taux).toMatchObject([{ numerateur: '1', denominateur: '3', valeurPct: '33.33' }, { numerateur: '200.00', denominateur: '300.00', valeurPct: '66.67' }]);
  });

  it('never shows 0 % when nothing was decided or due', () => {
    expect(buildIndicators([]).taux.map((item) => item.valeurPct)).toEqual([null, null]);
  });

  it.each([
    ['=HYPERLINK("x")', `"'=HYPERLINK(""x"")"`], ['+224', `'+224`], ['@cmd', `'@cmd`], ['-12.50', '-12.50'], ['-cmd', `'-cmd`], ['A;B', '"A;B"'], [null, ''],
  ])('writes the CSV cell %s safely', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  it('refuses an unknown axis, indicator or date', () => {
    const errors = (query: object) => validateSync(plainToInstance(IndicatorDetailQueryDto, query)).map((error) => error.property);
    expect(errors({ indicateur: 'DECAISSE', axe: 'BANQUE', from: '2026-01-31', page: '2' })).toEqual([]);
    expect(errors({ indicateur: 'X', axe: 'region; DROP', from: '2026-02-30', regionId: '1', page: '0' }).sort()).toEqual(['axe', 'from', 'indicateur', 'page', 'regionId']);
    expect(validateSync(plainToInstance(DashboardQueryDto, { from: '2026-02-30', to: '2026-02-28' })).map((error) => error.property)).toEqual(['from']);
  });
});
