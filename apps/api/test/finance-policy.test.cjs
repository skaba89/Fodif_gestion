'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAmortizationSchedule, validateAvailableAmount, validateImpact } = require('../src/finance-policy');
const { addMoney, compareMoney } = require('../src/money');

test('builds a complete schedule with exact principal reconciliation', () => {
  const schedule = buildAmortizationSchedule(1000000, 12, 3, '2026-01-31');
  assert.equal(schedule.length, 3);
  assert.equal(schedule[0].dueDate, '2026-02-28');
  assert.equal(schedule[1].dueDate, '2026-03-31');
  assert.equal(addMoney(...schedule.map((item) => item.capitalDue)), '1000000.00');
  assert.equal(compareMoney(schedule[0].interestDue, schedule[2].interestDue), 1);
});

test('rejects commitments above the financing ceiling', () => {
  assert.equal(validateAvailableAmount(400, 700, 1000, 'Disbursement'), 'Disbursement amount exceeds the available balance');
  assert.equal(validateAvailableAmount(300, 700, 1000, 'Disbursement'), null);
});

test('validates coherent impact employment totals', () => {
  assert.equal(validateImpact({ nombreEmployes: 10, emploisFemmes: 6, emploisHommes: 5 }), 'Gender employment totals cannot exceed total employees');
  assert.equal(validateImpact({ nombreEmployes: 10, emploisFemmes: 6, emploisHommes: 4, chiffreAffaires: 1200 }), null);
});

test('reconciles the principal to the cent beyond the exact range of floating point', () => {
  const schedule = buildAmortizationSchedule('123456789012345678.91', '7.3333', 7, '2026-01-31');
  assert.equal(addMoney(...schedule.map((item) => item.capitalDue)), '123456789012345678.91');
  for (const item of schedule) assert.equal(addMoney(item.capitalDue, item.interestDue), item.totalDue);
});

test('rounds interest half up from the exact rate', () => {
  // 100.50 x 12 % / 12 = 1.005, soit 1.01 ; en Number, 1.005 est stocké 1.00499...
  assert.equal(buildAmortizationSchedule('100.50', '12', 1, '2026-01-31')[0].interestDue, '1.01');
});

test('applies the ceiling to the cent, without tolerance', () => {
  assert.equal(validateAvailableAmount(100000.1, '150000.70', '250000.80', 'Repayment'), null);
  assert.equal(validateAvailableAmount(100000.11, '150000.70', '250000.80', 'Repayment'), 'Repayment amount exceeds the available balance');
  assert.equal(validateAvailableAmount(0.01, '99999999999999999.99', '99999999999999999.99', 'Repayment'), 'Repayment amount exceeds the available balance');
  assert.equal(validateAvailableAmount(0, '0', '10', 'Repayment'), 'Repayment amount must be positive');
});
