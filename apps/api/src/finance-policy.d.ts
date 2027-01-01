import { Money } from './money';

/** Montants en décimaux exacts à deux chiffres, à insérer tels quels en NUMERIC. */
export interface Installment { installmentNumber: number; dueDate: string; capitalDue: string; interestDue: string; totalDue: string }
export function buildAmortizationSchedule(amount: Money, annualRate: Money, durationMonths: number, startDate: string): Installment[];
export function validateAvailableAmount(amount: Money, committed: Money, ceiling: Money, label: string): string | null;
export function validateImpact(input: Record<string, unknown>): string | null;
