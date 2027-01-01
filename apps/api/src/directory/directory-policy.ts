import { ProfileDto } from './dto/directory.dto';

export const AGREEMENT_VERSION = '2027-01';
/** Shown with the results, and exactly what the query does. */
export const SEARCH_CRITERIA = 'Publications contrôlées et en cours, filtrées selon vos choix et classées par ordre alphabétique. Aucune entreprise n’est mise en avant.';
export const SMALL_COUNT = 3;

/** Phone numbers, account numbers and addresses do not belong in a public text. The human check remains. */
export function textProblem(dto: ProfileDto): string | null {
  const text = `${dto.titre}\n${dto.description}`;
  if (/\d(?:[\s.\-/]?\d){8,}/.test(text) || /[A-Z]{2}\d{2}[A-Z0-9 ]{10,}/.test(text)) return 'Retirez les numéros de téléphone, de compte ou d’identification du texte';
  if (/[^\s@]@[^\s@]/.test(text) || /https?:\/\//i.test(text)) return 'Retirez les adresses e-mail et les liens du texte : le contact a son propre champ';
  return null;
}

/** A very small group could reveal a company: its size is not given. */
export const maskedCount = (count: number): string => (count < SMALL_COUNT ? `moins de ${SMALL_COUNT}` : String(count));
