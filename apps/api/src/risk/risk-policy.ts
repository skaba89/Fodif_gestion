import { addMoney, compareMoney, divideRounded, fromCents, toCents, toScaled } from '../money';

/** Deterministic portfolio measures, in exact GNF. No personal attribute is read or used here. */
export interface Exposure {
  nature: 'PRET' | 'GARANTIE';
  entrepriseId: string; raisonSociale: string;
  banqueId: string | null; banque: string | null;
  secteurId: string | null; secteur: string | null;
  regionId: string | null; region: string | null;
  exposition: string; retard: string; joursRetard: number;
}
export type Indicator = 'EMPRUNTEUR' | 'BANQUE' | 'SECTEUR' | 'REGION' | 'RETARD_90';
export interface Share { id: string | null; nom: string; exposition: string; partPct: string; nombre: number }
export interface Stress { nombreEmprunteurs: number; pertePct: string; expositionTouchee: string; perte: string; partPct: string }

const UNKNOWN = 'Non renseigné';

/** Share of a total, as a percentage with two decimals. */
export function sharePct(part: string, total: string): string {
  return toCents(total) === 0n ? '0.00' : fromCents(divideRounded(toCents(part) * 10_000n, toCents(total)));
}

function group(rows: Exposure[], total: string, key: (row: Exposure) => [string | null, string | null]): Share[] {
  const groups = new Map<string | null, { nom: string; amounts: string[] }>();
  for (const row of rows) {
    const [id, nom] = key(row);
    const entry = groups.get(id) ?? { nom: nom ?? UNKNOWN, amounts: [] };
    entry.amounts.push(row.exposition);
    groups.set(id, entry);
  }
  return [...groups].map(([id, { nom, amounts }]) => {
    const exposition = addMoney(...amounts);
    return { id, nom, exposition, partPct: sharePct(exposition, total), nombre: amounts.length };
  }).sort((a, b) => compareMoney(b.exposition, a.exposition) || a.nom.localeCompare(b.nom, 'fr') || String(a.id).localeCompare(String(b.id)));
}

const AGES = [['A_JOUR', 0, 0], ['1_30', 1, 30], ['31_90', 31, 90], ['PLUS_90', 91, Infinity]] as const;

export function buildRiskReport(rows: Exposure[], thresholds: { indicateur: Indicator; seuilPct: string }[]) {
  const sum = (items: Exposure[], field: 'exposition' | 'retard' = 'exposition') => addMoney(...items.map((row) => row[field]));
  const total = sum(rows);
  const loans = rows.filter((row) => row.nature === 'PRET');
  const totalLoans = sum(loans);
  const concentrations = {
    EMPRUNTEUR: group(rows, total, (row) => [row.entrepriseId, row.raisonSociale]),
    BANQUE: group(rows, total, (row) => [row.banqueId, row.banque]),
    SECTEUR: group(rows, total, (row) => [row.secteurId, row.secteur]),
    REGION: group(rows, total, (row) => [row.regionId, row.region]),
  };
  const retards = AGES.map(([tranche, from, to]) => {
    const items = loans.filter((row) => row.joursRetard >= from && row.joursRetard <= to);
    const exposition = sum(items);
    return { tranche, nombre: items.length, exposition, montantEnRetard: sum(items, 'retard'), partPct: sharePct(exposition, totalLoans) };
  });
  const alertes = thresholds.flatMap(({ indicateur, seuilPct }) => {
    const measured = indicateur === 'RETARD_90'
      ? [{ nom: 'Prêts en retard de plus de 90 jours', partPct: retards[3].partPct }]
      // "Unknown" is missing data, not a concentration: it is reported as such below.
      : concentrations[indicateur].filter((share) => share.id !== null);
    return measured.filter((item) => compareMoney(item.partPct, seuilPct) > 0)
      .map((item) => ({ indicateur, nom: item.nom, partPct: item.partPct, seuilPct }));
  });
  return {
    expositionTotale: total, expositionPrets: totalLoans, expositionGaranties: sum(rows.filter((row) => row.nature === 'GARANTIE')),
    concentrations, retards, alertes,
    donneesManquantes: {
      banque: rows.filter((row) => !row.banqueId).length, secteur: rows.filter((row) => !row.secteurId).length,
      region: rows.filter((row) => !row.regionId).length,
    },
  };
}
export type RiskReport = ReturnType<typeof buildRiskReport>;

/** Synthetic scenario: the N largest borrowers default and `pertePct` of their exposure is lost. */
export function stress(report: RiskReport, nombreEmprunteurs: number, pertePct: number | string): Stress {
  const expositionTouchee = addMoney(...report.concentrations.EMPRUNTEUR.slice(0, nombreEmprunteurs).map((share) => share.exposition));
  const perte = fromCents(divideRounded(toCents(expositionTouchee) * toScaled(pertePct, 2), 10_000n));
  return {
    nombreEmprunteurs: Math.min(nombreEmprunteurs, report.concentrations.EMPRUNTEUR.length), pertePct: addMoney(pertePct),
    expositionTouchee, perte, partPct: sharePct(perte, report.expositionTotale),
  };
}
