import { guaranteedAmount } from '../src/guarantees/coverage';

describe('Guaranteed amount', () => {
  it.each([
    ['1000000', 50, '500000.00'],
    [1_000_000, '100', '1000000.00'],
    ['0.01', 50, '0.01'],
    ['0.01', 49.99, '0.00'],
    ['100.01', '33.33', '33.33'],
    ['9999999999999.99', '99.99', '9998999999999.99'],
  ])('covers %s at %s %% as %s', (loan, coverage, expected) => {
    expect(guaranteedAmount(loan, coverage)).toBe(expected);
  });
  it('refuses a coverage that would lose precision', () => {
    expect(() => guaranteedAmount('100', '33.333')).toThrow(RangeError);
  });
});
