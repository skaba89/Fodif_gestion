'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { canDeactivateUser, normalizeRoleCodes, requiresMfa, validateUserScope } = require('../src/admin-policy');

test('normalizes and deduplicates role codes', () => {
  assert.deepEqual(normalizeRoleCodes([' pme ', 'AGENT_FODIP', 'PME']), ['AGENT_FODIP', 'PME']);
});

test('requires an enterprise scope for a PME account', () => {
  assert.equal(validateUserScope(['PME'], null), 'PME_ENTERPRISE_SCOPE_REQUIRED');
  assert.equal(validateUserScope(['PME'], 'company-id'), null);
});

test('requires a partner bank scope for a PARTENAIRE_BANCAIRE account (axe D1)', () => {
  assert.equal(validateUserScope(['PARTENAIRE_BANCAIRE'], null, null), 'PARTENAIRE_BANK_SCOPE_REQUIRED');
  assert.equal(validateUserScope(['PARTENAIRE_BANCAIRE'], null, 'bank-id'), null);
});

test('rejects a stale enterprise or partner bank scope left over from a previous role', () => {
  assert.equal(validateUserScope(['AGENT_FODIP'], 'company-id', null), 'PME_ENTERPRISE_SCOPE_NOT_ALLOWED');
  assert.equal(validateUserScope(['AGENT_FODIP'], null, 'bank-id'), 'PARTENAIRE_BANK_SCOPE_NOT_ALLOWED');
  assert.equal(validateUserScope(['PME'], 'company-id', 'bank-id'), 'PARTENAIRE_BANK_SCOPE_NOT_ALLOWED');
  assert.equal(validateUserScope(['AGENT_FODIP'], null, null), null);
});

test('never combines the technical administrator with a business role', () => {
  assert.equal(validateUserScope(['SUPER_ADMIN'], null, null), null);
  assert.equal(validateUserScope(['SUPER_ADMIN', 'COMITE_FINANCEMENT'], null, null), 'SUPER_ADMIN_ROLE_EXCLUSIVE');
  assert.equal(validateUserScope(['SUPER_ADMIN', 'PME'], 'company-id', null), 'SUPER_ADMIN_ROLE_EXCLUSIVE');
});

test('identifies privileged roles requiring MFA', () => {
  assert.equal(requiresMfa(['DIRECTION_FODIP']), true);
  assert.equal(requiresMfa(['PME']), false);
});

test('protects the current and last active super administrator', () => {
  assert.equal(canDeactivateUser('a', 'a', ['SUPER_ADMIN'], 2), false);
  assert.equal(canDeactivateUser('a', 'b', ['SUPER_ADMIN'], 1), false);
  assert.equal(canDeactivateUser('a', 'b', ['SUPER_ADMIN'], 2), true);
  assert.equal(canDeactivateUser('a', 'b', ['PME'], 1), true);
});
