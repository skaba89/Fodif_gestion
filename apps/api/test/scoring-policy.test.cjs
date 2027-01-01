const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateScore, canScoreApplication, classifyScore } = require('../src/scoring-policy');

const criteria = [
  { id: 'c1', code: 'FINANCE', poids: 60, scoreMax: 100 },
  { id: 'c2', code: 'IMPACT', poids: 40, scoreMax: 20 },
];

test('calculates a normalized weighted score and classification', () => {
  const score = calculateScore(criteria, [
    { code: 'FINANCE', scoreObtenu: 80 },
    { code: 'IMPACT', scoreObtenu: 10 },
  ]);
  assert.equal(score.scoreTotal, 68);
  assert.deepEqual(classifyScore(score.scoreTotal), { niveauRisque: 'MODERE', recommandation: 'FAVORABLE_SOUS_CONDITIONS' });
});

test('requires every criterion exactly once and enforces score limits', () => {
  assert.throws(() => calculateScore(criteria, [{ code: 'FINANCE', scoreObtenu: 80 }]));
  assert.throws(() => calculateScore(criteria, [
    { code: 'FINANCE', scoreObtenu: 101 }, { code: 'IMPACT', scoreObtenu: 10 },
  ]));
});

test('only the assigned agent can score an application in instruction', () => {
  assert.equal(canScoreApplication({ sub: 'a1' }, { statut: 'EN_INSTRUCTION', agentResponsableId: 'a1' }), true);
  assert.equal(canScoreApplication({ sub: 'a2' }, { statut: 'EN_INSTRUCTION', agentResponsableId: 'a1' }), false);
  assert.equal(canScoreApplication({ sub: 'a1' }, { statut: 'PRET_COMITE', agentResponsableId: 'a1' }), false);
});

const reference = [20, 30, 30, 20].map((poids, index) => ({ id: `r${index}`, code: `R${index}`, poids: `${poids}.000`, scoreMax: '100.00' }));
const notes = (values, more = {}) => values.map((scoreObtenu, index) => ({ code: `R${index}`, scoreObtenu, ...(more[index] ?? {}) }));

test('totals are exact where floats were 0.01 off, whatever the order of the criteria', () => {
  // Each of these three gave 0.01 less before.
  for (const [values, expected] of [[[36.15, 29.59, 9.22, 36.26], 26.13], [[64.57, 98.7, 80.51, 65.79], 79.84], [[10.97, 91.51, 76.44, 79.28], 68.44]]) {
    assert.equal(calculateScore(reference, notes(values)).scoreTotal, expected);
  }
  let seed = 7;
  const next = () => { seed = (seed * 48271) % 2147483647; return seed % 10001; };
  for (let round = 0; round < 20_000; round += 1) {
    const cents = [next(), next(), next(), next()];
    const exact = Math.floor((cents[0] * 20 + cents[1] * 30 + cents[2] * 30 + cents[3] * 20 + 50) / 100) / 100;
    const answers = notes(cents.map((value) => value / 100));
    assert.equal(calculateScore(reference, answers).scoreTotal, exact);
    assert.equal(calculateScore([...reference].reverse(), [...answers].reverse()).scoreTotal, exact);
  }
});

test('a missing figure never changes the note, but shows how far the total could move', () => {
  const complete = calculateScore(reference, notes([80, 80, 80, 80]));
  assert.deepEqual([complete.scoreMin, complete.scoreTotal, complete.scoreMax, complete.resultatFragile], [80, 80, 80, false]);
  const missing = calculateScore(reference, notes([80, 80, 80, 80], { 1: { donneeManquante: true, commentaire: 'Bilan attendu', provenance: 'DECLARATION' } }));
  assert.deepEqual([missing.scoreMin, missing.scoreTotal, missing.scoreMax, missing.resultatFragile], [56, 80, 86, true]);
  assert.equal(missing.niveauRisque, 'FAIBLE');
  assert.equal(missing.details[1].provenance, 'DECLARATION');
  assert.throws(() => calculateScore(reference, notes([80, 80, 80, 80], { 1: { donneeManquante: true, commentaire: ' ' } })), /expliquée/);
});

test('refuses a note that is not a plain decimal', () => {
  for (const value of [-1, NaN, Infinity, 1e-7, '8O', null]) assert.throws(() => calculateScore(reference, notes([value, 1, 1, 1])), /outside allowed range/);
});
