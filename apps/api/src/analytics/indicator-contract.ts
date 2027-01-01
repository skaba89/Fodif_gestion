import { divideRounded, fromCents, toCents } from '../money';

/** KPI contract: what each figure means, where it comes from and which date the period filters. */
export const INDICATORS = {
  DEMANDE: { libelle: 'Montant demandé', definition: 'Dossiers déposés, hors brouillons', date: 'dépôt du dossier', source: 'dossiers_financement' },
  ACCORDE: { libelle: 'Montant accordé', definition: 'Dernière décision du comité favorable', date: 'décision du comité', source: 'decisions_comite' },
  REFUSE: { libelle: 'Montant demandé des dossiers refusés', definition: 'Dernière décision du comité défavorable', date: 'décision du comité', source: 'decisions_comite' },
  DECAISSE: { libelle: 'Montant décaissé', definition: 'Décaissements effectués', date: 'versement', source: 'decaissements' },
  REMBOURSE: { libelle: 'Montant remboursé', definition: 'Tous les paiements reçus, intérêts compris', date: 'paiement', source: 'remboursements' },
  ECHU: { libelle: 'Échéances échues', definition: 'Capital et intérêts dont la date est passée', date: 'échéance', source: 'echeances' },
  ECHU_REGLE: { libelle: 'Réglé sur ces échéances', definition: 'Paiements rattachés aux échéances échues, plafonnés au montant dû', date: 'échéance', source: 'remboursements' },
  EXPOSITION_PRET: { libelle: 'Exposition des prêts', definition: 'Décaissé moins capital remboursé, aujourd’hui', date: null, source: 'vw_risk_exposure' },
  EXPOSITION_GARANTIE: { libelle: 'Exposition des garanties', definition: 'Garanties engagées moins recouvrements, aujourd’hui', date: null, source: 'vw_risk_exposure' },
} as const;
export type IndicatorCode = keyof typeof INDICATORS;
export const INDICATOR_CODES = Object.keys(INDICATORS) as IndicatorCode[];

export interface IndicatorTotal { indicateur: IndicatorCode; nombre: number; montant: string }
export interface Rate { code: string; libelle: string; numerateur: string; denominateur: string; unite: 'GNF' | 'dossiers'; valeurPct: string | null }

/** Null, never 0 %, when there is nothing to divide by. */
function rate(code: string, libelle: string, numerator: string, denominator: string, unite: Rate['unite']): Rate {
  const [top, bottom] = [toCents(numerator), toCents(denominator)];
  return { code, libelle, numerateur: numerator, denominateur: denominator, unite, valeurPct: bottom === 0n ? null : fromCents(divideRounded(top * 10_000n, bottom)) };
}

export function buildIndicators(rows: IndicatorTotal[]) {
  const totals = INDICATOR_CODES.map((code) => {
    const row = rows.find((item) => item.indicateur === code);
    return { code, ...INDICATORS[code], nombre: row?.nombre ?? 0, montant: fromCents(toCents(row?.montant ?? '0')) };
  });
  const of = (code: IndicatorCode) => totals.find((item) => item.code === code)!;
  const approved = of('ACCORDE').nombre;
  return {
    indicateurs: totals,
    taux: [
      rate('APPROBATION', 'Dossiers accordés sur dossiers décidés', String(approved), String(approved + of('REFUSE').nombre), 'dossiers'),
      rate('REGLEMENT', 'Réglé sur échéances échues', of('ECHU_REGLE').montant, of('ECHU').montant, 'GNF'),
    ],
  };
}

/** A cell starting like a formula is neutralised: company names are typed by users. */
export function csvCell(value: string | null): string {
  const text = value ?? '';
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
