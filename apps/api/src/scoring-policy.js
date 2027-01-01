'use strict';

// Exact integer arithmetic: with floats, 1.4 % of totals were 0.01 off and could depend on the order of the criteria.
const SCALE = 10_000n;

/** Decimal with at most 4 places, as an integer number of ten-thousandths; null when it is not one. */
function units(value) {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(String(value));
  return match ? BigInt(match[1]) * SCALE + BigInt((match[2] ?? '').padEnd(4, '0')) : null;
}

/** numerator / denominator rounded half up to `decimals` places. */
function ratio(numerator, denominator, decimals) {
  const factor = 10n ** BigInt(decimals);
  return Number((2n * numerator * factor + denominator) / (2n * denominator)) / Number(factor);
}

function classifyScore(score) {
  if (score >= 75) return { niveauRisque: 'FAIBLE', recommandation: 'FAVORABLE' };
  if (score >= 50) return { niveauRisque: 'MODERE', recommandation: 'FAVORABLE_SOUS_CONDITIONS' };
  return { niveauRisque: 'ELEVE', recommandation: 'DEFAVORABLE' };
}

/** 100 x sum(note / max x weight) / total weight, rounded once at the very end. */
function weightedTotal(items, totalWeight, noteOf) {
  let numerator = 0n;
  let denominator = 1n;
  for (const item of items) {
    numerator = numerator * item.max + 100n * noteOf(item) * item.weight * denominator;
    denominator *= item.max;
  }
  return ratio(numerator, denominator * totalWeight, 2);
}

function calculateScore(criteria, answers) {
  if (!Array.isArray(criteria) || criteria.length === 0) throw new Error('Active scoring model has no criteria');
  if (!Array.isArray(answers) || answers.length !== criteria.length) throw new Error('Every scoring criterion must be answered');

  const answerByCode = new Map();
  for (const answer of answers) {
    if (!answer || typeof answer.code !== 'string' || answerByCode.has(answer.code)) throw new Error('Scoring criterion codes must be unique');
    answerByCode.set(answer.code, answer);
  }

  const items = criteria.map((criterion) => {
    const answer = answerByCode.get(criterion.code);
    if (!answer) throw new Error(`Missing scoring criterion: ${criterion.code}`);
    const weight = units(criterion.poids);
    const max = units(criterion.scoreMax);
    if (weight === null || max === null || max === 0n) throw new Error(`Invalid scoring model for criterion: ${criterion.code}`);
    const note = units(answer.scoreObtenu);
    if (note === null || note > max) throw new Error(`Score outside allowed range for criterion: ${criterion.code}`);
    const commentaire = typeof answer.commentaire === 'string' ? answer.commentaire.trim() : '';
    const donneeManquante = answer.donneeManquante === true;
    if (donneeManquante && commentaire.length < 3) throw new Error(`Une donnée manquante doit être expliquée : ${criterion.code}`);
    return { criterion, weight, max, note, commentaire, donneeManquante, provenance: answer.provenance ?? null };
  });
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0n);
  if (totalWeight === 0n) throw new Error('Scoring model weight must be positive');

  const scoreTotal = weightedTotal(items, totalWeight, (item) => item.note);
  // What the total could become once the missing data is known: the note itself is never guessed.
  const scoreMin = weightedTotal(items, totalWeight, (item) => (item.donneeManquante ? 0n : item.note));
  const scoreMax = weightedTotal(items, totalWeight, (item) => (item.donneeManquante ? item.max : item.note));
  return {
    scoreTotal,
    ...classifyScore(scoreTotal),
    scoreMin,
    scoreMax,
    resultatFragile: classifyScore(scoreMin).niveauRisque !== classifyScore(scoreMax).niveauRisque,
    details: items.map((item) => ({
      critereId: item.criterion.id,
      code: item.criterion.code,
      poids: String(item.criterion.poids),
      scoreMax: String(item.criterion.scoreMax),
      scoreObtenu: ratio(item.note, SCALE, 2),
      contribution: ratio(100n * item.note * item.weight, item.max * totalWeight, 4),
      commentaire: item.commentaire,
      provenance: item.provenance,
      donneeManquante: item.donneeManquante,
    })),
  };
}

function canScoreApplication(user, application) {
  return Boolean(user && application && application.statut === 'EN_INSTRUCTION' && application.agentResponsableId === user.sub);
}

module.exports = { calculateScore, canScoreApplication, classifyScore };
