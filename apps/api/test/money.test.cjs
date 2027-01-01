'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_AMOUNT, addMoney, compareMoney, divideRounded, fromCents, toCents } = require('../src/money');

test('adds and compares without floating point drift', () => {
  assert.notEqual(150000.7 + 100000.1, 250000.8);
  assert.equal(addMoney(150000.7, '100000.10'), '250000.80');
  assert.equal(addMoney(), '0.00');
  assert.equal(compareMoney('250000.80', 250000.8), 0);
  assert.equal(compareMoney('99999999999999999.98', '99999999999999999.99'), -1);
});

test('formats cents, including small and negative amounts', () => {
  assert.equal(fromCents(5n), '0.05');
  assert.equal(fromCents(-105n), '-1.05');
  assert.equal(toCents('-0.05'), -5n);
});

test('rounds half up', () => {
  assert.equal(divideRounded(5n, 2n), 3n);
  assert.equal(divideRounded(4n, 3n), 1n);
});

test('refuses any amount it cannot represent exactly', () => {
  for (const value of ['', 'abc', '1e3', '1.005', 1.005, NaN, Infinity, null, undefined, MAX_AMOUNT + 1]) {
    assert.throws(() => toCents(value), RangeError);
  }
  assert.equal(toCents('1.5000'), 150n);
  assert.throws(() => toCents('1.5001'), RangeError);
  assert.equal(toCents(MAX_AMOUNT - 0.01), 999999999999999n);
});
