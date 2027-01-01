import { buildRiskReport, Exposure, sharePct, stress } from '../src/risk/risk-policy';

const row = (values: Partial<Exposure>): Exposure => ({
  nature: 'PRET', entrepriseId: 'e1', raisonSociale: 'Alpha', banqueId: 'b1', banque: 'Banque 1', secteurId: 's1', secteur: 'Agro',
  regionId: 'r1', region: 'Kindia', exposition: '100.00', retard: '0', joursRetard: 0, ...values,
});
const ROWS = [
  row({ exposition: '600.10' }),
  row({ nature: 'GARANTIE', exposition: '100.20', banqueId: 'b2', banque: 'Banque 2' }),
  row({ entrepriseId: 'e2', raisonSociale: 'Beta', exposition: '299.70', retard: '50.05', joursRetard: 91, secteurId: null, secteur: null, regionId: null, region: null }),
];

describe('Risk policy', () => {
  it('adds loans and guarantees of one borrower exactly and ranks them', () => {
    const report = buildRiskReport(ROWS, []);
    expect(report).toMatchObject({ expositionTotale: '1000.00', expositionPrets: '899.80', expositionGaranties: '100.20' });
    expect(report.concentrations.EMPRUNTEUR).toEqual([
      { id: 'e1', nom: 'Alpha', exposition: '700.30', partPct: '70.03', nombre: 2 },
      { id: 'e2', nom: 'Beta', exposition: '299.70', partPct: '29.97', nombre: 1 },
    ]);
    expect(report.donneesManquantes).toEqual({ banque: 0, secteur: 1, region: 1 });
  });

  it('gives the same result whatever the order of the rows', () => {
    expect(buildRiskReport([...ROWS].reverse(), [])).toEqual(buildRiskReport(ROWS, []));
  });

  it.each([[0, 'A_JOUR'], [1, '1_30'], [30, '1_30'], [31, '31_90'], [90, '31_90'], [91, 'PLUS_90']])('puts %s days late in %s', (joursRetard, tranche) => {
    const ages = buildRiskReport([row({ joursRetard })], []).retards;
    expect(ages.filter((age) => age.nombre === 1).map((age) => age.tranche)).toEqual([tranche]);
  });

  it('alerts only above an approved threshold, and never for missing data', () => {
    expect(buildRiskReport(ROWS, []).alertes).toEqual([]);
    expect(buildRiskReport(ROWS, [{ indicateur: 'EMPRUNTEUR', seuilPct: '70.03' }]).alertes).toEqual([]);
    expect(buildRiskReport(ROWS, [
      { indicateur: 'EMPRUNTEUR', seuilPct: '70.02' }, { indicateur: 'SECTEUR', seuilPct: '20' }, { indicateur: 'RETARD_90', seuilPct: '33.30' },
    ]).alertes.map((alert) => `${alert.indicateur} ${alert.nom} ${alert.partPct}`)).toEqual([
      'EMPRUNTEUR Alpha 70.03', 'SECTEUR Agro 70.03', 'RETARD_90 Prêts en retard de plus de 90 jours 33.31',
    ]);
  });

  it('computes a synthetic loss and accepts an empty portfolio', () => {
    const report = buildRiskReport(ROWS, []);
    expect(stress(report, 1, 33.33)).toEqual({ nombreEmprunteurs: 1, pertePct: '33.33', expositionTouchee: '700.30', perte: '233.41', partPct: '23.34' });
    expect(stress(report, 50, 100)).toMatchObject({ nombreEmprunteurs: 2, perte: '1000.00', partPct: '100.00' });
    expect(stress(buildRiskReport([], []), 5, 50)).toMatchObject({ nombreEmprunteurs: 0, perte: '0.00', partPct: '0.00' });
    expect(sharePct('1', '3')).toBe('33.33');
  });
});
