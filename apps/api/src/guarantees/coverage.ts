import { divideRounded, fromCents, toCents, toScaled } from '../money';

/** Guaranteed amount in exact GNF: loan x coverage %, rounded to the nearest hundredth. */
export function guaranteedAmount(loan: string | number, coveragePct: string | number): string {
  return fromCents(divideRounded(toCents(loan) * toScaled(coveragePct, 2), 10_000n));
}
