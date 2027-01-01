import { addMoney, compareMoney, toCents } from '../money';

/** Minimal contract: monthly totals only. Anything else in an answer is refused, not ignored. */
export const CONTRACT_VERSION = 1;
export const CONSENT_TEXT_VERSION = '2027-01';
export const MAX_MONTHS = 12;

export interface CashFlowMonth {
  mois: string; soldeDebut: string; encaissements: string; decaissements: string; soldeFin: string; complet: boolean;
}
export interface CashFlowReport { arreteAt: string; mois: CashFlowMonth[] }

const MONTH_KEYS = ['complet', 'decaissements', 'encaissements', 'mois', 'soldeDebut', 'soldeFin'];
const REPORT_KEYS = ['arreteAt', 'devise', 'entreprise', 'mois', 'version'];
const AMOUNT = /^-?\d{1,15}(\.\d{1,2})?$/;

const sameKeys = (value: object, keys: string[]) => Object.keys(value).sort().join() === keys.join();
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const currentMonth = (now: Date) => now.toISOString().slice(0, 7);
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Returns the normalised month, or null when a figure is malformed or the balances do not add up. */
export function checkMonth(value: unknown, now: Date): CashFlowMonth | null {
  if (!isRecord(value) || !sameKeys(value, MONTH_KEYS) || typeof value.complet !== 'boolean') return null;
  const { mois, soldeDebut, encaissements, decaissements, soldeFin, complet } = value;
  if (typeof mois !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mois) || mois > currentMonth(now) || mois < '2000-01') return null;
  // A float would already have lost its cents: amounts travel as decimal strings.
  const amounts = [soldeDebut, encaissements, decaissements, soldeFin];
  if (!amounts.every((amount): amount is string => typeof amount === 'string' && AMOUNT.test(amount))) return null;
  const [opening, received, paid, closing] = amounts.map((amount) => addMoney(amount));
  if (toCents(received) < 0n || toCents(paid) < 0n) return null;
  if (toCents(opening) + toCents(received) - toCents(paid) !== toCents(closing)) return null;
  // The running month is never complete, whatever the source says.
  return { mois, soldeDebut: opening, encaissements: received, decaissements: paid, soldeFin: closing, complet: complet && mois < currentMonth(now) };
}

/** Accepts the whole report or nothing: a partly wrong source is not trusted for the rest. */
export function parseReport(value: unknown, companyId: string, now: Date): CashFlowReport | null {
  if (!isRecord(value) || !sameKeys(value, REPORT_KEYS) || value.version !== CONTRACT_VERSION || value.devise !== 'GNF') return null;
  if (value.entreprise !== companyId || !Array.isArray(value.mois) || value.mois.length > MAX_MONTHS) return null;
  const arreteAt = typeof value.arreteAt === 'string' ? new Date(value.arreteAt) : null;
  if (!arreteAt || Number.isNaN(arreteAt.getTime()) || arreteAt.getTime() > now.getTime() + 60_000) return null;
  const months = value.mois.map((month) => checkMonth(month, now));
  if (!months.every((month): month is CashFlowMonth => month !== null)) return null;
  const sorted = [...months].sort((a, b) => a.mois.localeCompare(b.mois));
  for (let index = 1; index < sorted.length; index += 1) {
    const [previous, next] = [sorted[index - 1], sorted[index]];
    if (previous.mois === next.mois) return null;
    if (shiftMonth(previous.mois, 1) === next.mois && compareMoney(previous.soldeFin, next.soldeDebut) !== 0) return null;
  }
  return { arreteAt: arreteAt.toISOString(), mois: sorted };
}

/** Complete months absent from the last six, for one source or all of them. */
export function missingMonths(months: { mois: string; complet: boolean }[], now: Date): string[] {
  const known = new Set(months.filter((month) => month.complet).map((month) => month.mois));
  return [-6, -5, -4, -3, -2, -1].map((delta) => shiftMonth(currentMonth(now), delta)).filter((month) => !known.has(month));
}
