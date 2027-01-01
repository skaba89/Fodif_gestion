import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { addMoney, fromCents, toCents } from '../money';
import { CONTRACT_VERSION, currentMonth, shiftMonth } from './cash-flow-contract';

export const KORA_CONNECTOR = Symbol('KORA_CONNECTOR');

/** `null` when sharing is not available. The answer is untrusted: it goes through parseReport. */
export interface KoraConnector { source: 'KORA_FICTIF'; monthlyReport(companyId: string, now: Date): Promise<unknown> }

/** Invented but stable figures, so a demonstration and a test give the same result twice. */
export const syntheticKoraConnector: KoraConnector = {
  source: 'KORA_FICTIF',
  monthlyReport(companyId, now) {
    let opening = '5000000.00';
    const mois = [-6, -5, -4, -3, -2, -1].map((delta) => {
      const month = shiftMonth(currentMonth(now), delta);
      const seed = createHash('sha256').update(`${companyId}:${month}`).digest();
      const encaissements = addMoney(20_000_000 + seed.readUInt16BE(0) * 100);
      const decaissements = addMoney(18_000_000 + seed.readUInt16BE(2) * 100);
      const soldeDebut = opening;
      opening = fromCents(toCents(soldeDebut) + toCents(encaissements) - toCents(decaissements));
      return { mois: month, soldeDebut, encaissements, decaissements, soldeFin: opening, complet: true };
    });
    return Promise.resolve({ version: CONTRACT_VERSION, devise: 'GNF', entreprise: companyId, arreteAt: now.toISOString(), mois });
  },
};

/** No real connector exists: it needs an agreement, an authorised access and a test environment. */
export function createKoraConnector(config: ConfigService): KoraConnector | null {
  const selected = (config.get<string>('KORA_CONNECTOR') ?? '').trim().toLowerCase() || 'disabled';
  if (selected === 'disabled') return null;
  if (selected === 'synthetic') return syntheticKoraConnector;
  throw new Error(`Unsupported KORA_CONNECTOR: ${selected}`);
}
