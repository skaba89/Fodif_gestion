import { VisitReportDto } from './dto/field-visit.dto';

/** First reason why a report cannot be accepted, or null. The database enforces the same rules. */
export function reportProblem(report: VisitReportDto, today: string): string | null {
  if (report.dateVisite > today) return 'La date de la visite est dans le futur';
  if (report.periode > report.dateVisite) return 'La période mesurée doit précéder la visite';
  const jobs = [report.nombreEmployes, report.emploisFemmes, report.emploisCrees].some((value) => value != null);
  if (!jobs && report.chiffreAffaires == null && report.productionLocale == null) return 'Renseignez au moins un indicateur';
  if (report.emploisFemmes != null && (report.nombreEmployes == null || report.emploisFemmes > report.nombreEmployes)) {
    return 'Le nombre de femmes ne peut pas dépasser le nombre d’employés';
  }
  if (report.photos && !report.accordPhotos) return 'Confirmez l’accord de l’entreprise pour les photos';
  const pairs: [string, boolean, unknown][] = [
    ['les emplois', jobs, report.preuveEmploi],
    ['le chiffre d’affaires', report.chiffreAffaires != null, report.preuveCa],
    ['la production', report.productionLocale != null, report.preuveProduction],
  ];
  for (const [name, filled, proof] of pairs) {
    if (filled && !proof) return `Indiquez la preuve pour ${name}`;
    if (!filled && proof) return `Une preuve est indiquée sans valeur pour ${name}`;
  }
  return null;
}
