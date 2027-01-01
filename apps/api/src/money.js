'use strict';

/**
 * Arithmétique GNF exacte. Les montants sont stockés en NUMERIC(20,2) ; ils sont calculés ici en
 * centièmes entiers (BigInt), jamais en virgule flottante : 150000.7 + 100000.1 vaut
 * 250000.80000000002 en Number, et aucune tolérance ne doit compenser cet écart.
 */

// Au-delà, un nombre JSON ne distingue plus tous les centièmes (15 chiffres significatifs garantis).
const MAX_AMOUNT = 10_000_000_000_000;
const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/** Convertit un décimal exact en entier de `scale` décimales ; refuse toute perte de précision. */
function toScaled(value, scale) {
  if (typeof value === 'number' && !(Math.abs(value) <= MAX_AMOUNT)) throw new RangeError('Amount is out of the exact range');
  const match = DECIMAL.exec(typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '');
  if (!match) throw new RangeError('A decimal amount is required');
  const fraction = match[3] ?? '';
  if (/[^0]/.test(fraction.slice(scale))) throw new RangeError(`Amount has more than ${scale} decimal places`);
  const scaled = BigInt(match[2] + fraction.slice(0, scale).padEnd(scale, '0'));
  return match[1] ? -scaled : scaled;
}

function toCents(value) {
  return toScaled(value, 2);
}

/** Décimal à deux chiffres, directement accepté par une colonne NUMERIC. */
function fromCents(cents) {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Division d'entiers positifs, arrondie au plus proche, demi vers le haut. */
function divideRounded(numerator, denominator) {
  return (2n * numerator + denominator) / (2n * denominator);
}

function addMoney(...values) {
  return fromCents(values.reduce((sum, value) => sum + toCents(value), 0n));
}

/** -1, 0 ou 1. */
function compareMoney(left, right) {
  const difference = toCents(left) - toCents(right);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

module.exports = { MAX_AMOUNT, addMoney, compareMoney, divideRounded, fromCents, toCents, toScaled };
