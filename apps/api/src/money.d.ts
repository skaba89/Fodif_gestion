export type Money = string | number;
export const MAX_AMOUNT: number;
export function toScaled(value: Money, scale: number): bigint;
export function toCents(value: Money): bigint;
export function fromCents(cents: bigint): string;
export function divideRounded(numerator: bigint, denominator: bigint): bigint;
export function addMoney(...values: Money[]): string;
export function compareMoney(left: Money, right: Money): -1 | 0 | 1;
