export interface ScoringCriterion { id: string; code: string; poids: number | string; scoreMax: number | string }
export interface ScoringAnswer { code: string; scoreObtenu: number; commentaire?: string; provenance?: string; donneeManquante?: boolean }
export interface ScoreResult {
  scoreTotal: number;
  niveauRisque: 'FAIBLE' | 'MODERE' | 'ELEVE';
  recommandation: 'FAVORABLE' | 'FAVORABLE_SOUS_CONDITIONS' | 'DEFAVORABLE';
  /** Bounds of the total if the missing data turned out to be the worst or the best. */
  scoreMin: number;
  scoreMax: number;
  /** The risk level depends on the missing data. */
  resultatFragile: boolean;
  details: Array<{
    critereId: string; code: string; poids: string; scoreMax: string; scoreObtenu: number; contribution: number;
    commentaire: string; provenance: string | null; donneeManquante: boolean;
  }>;
}
export function calculateScore(criteria: ScoringCriterion[], answers: ScoringAnswer[]): ScoreResult;
export function classifyScore(score: number): Pick<ScoreResult, 'niveauRisque' | 'recommandation'>;
export function canScoreApplication(user: { sub: string }, application: { statut: string; agentResponsableId?: string | null }): boolean;
