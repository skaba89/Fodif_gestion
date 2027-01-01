import { divideRounded, fromCents, toCents } from '../money';

/** Share of the planned change that was reached. Negative when the situation got worse, never capped. */
export function progressPct(start: string, target: string, measured: string | null): string | null {
  if (measured === null) return null;
  let [change, planned] = [toCents(measured) - toCents(start), toCents(target) - toCents(start)];
  if (planned === 0n) return null;
  if (planned < 0n) [change, planned] = [-change, -planned];
  const size = divideRounded((change < 0n ? -change : change) * 10_000n, planned);
  return fromCents(change < 0n ? -size : size);
}
