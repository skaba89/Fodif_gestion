import type { ReactNode } from 'react';
import portal from '../entrepreneur/portal.module.css';

export type SupportStep = {
  id: string; formation: string; datePrevue: string; indicateur: string; valeurDepart: string; valeurCible: string; statut: string; dateSeance: string | null;
  heuresSuivies: number | null; confirmee: boolean; valeurMesuree: string | null; dateMesure: string | null; preuve: string | null; progressionPct: string | null;
};
export type SupportPlan = { id: string; objectif: string; statut: string; bilan: string | null; numeroFinancement: string; raisonSociale: string; agent: string; etapes: SupportStep[] };

const STATUS: Record<string, string> = { PREVUE: 'Prévue', SUIVIE: 'Suivie', ABSENTE: 'Absence' };
export const PROOFS: [string, string][] = [['DECLARATION', 'Déclaration de l’entreprise'], ['DOCUMENT_VU', 'Document consulté'], ['CONSTAT', 'Constat sur place']];
// Exact decimal strings: grouping only, no float.
const number = (value: string) => value.replace(/\.00$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))(?<!,\d*)/g, ' ');
const day = (value: string) => value.split('-').reverse().join('/');

/** One support plan, as the Direction, the agent and the company see it. */
export default function SupportPlanCard({ plan, actions, children }: { plan: SupportPlan; actions?: (step: SupportStep) => ReactNode; children?: ReactNode }) {
  return <article className={`${portal.card} ${portal.formCard} ${portal.section}`} data-testid="support-plan">
    <h2>{plan.raisonSociale} · {plan.numeroFinancement}</h2>
    <p><strong>{plan.statut === 'OUVERT' ? 'Plan ouvert' : 'Plan clos'}</strong> · suivi par {plan.agent} · {plan.objectif}</p>
    {plan.bilan ? <p>Bilan : {plan.bilan}</p> : null}
    {plan.etapes.length === 0 ? <p>Aucune formation prévue.</p> : null}
    {plan.etapes.map((step) => <section key={step.id} data-testid="support-step" aria-label={step.formation}>
      <h3>{step.formation}</h3>
      <p>{STATUS[step.statut]} · {step.dateSeance ? `séance du ${day(step.dateSeance)}` : `prévue le ${day(step.datePrevue)}`}{step.heuresSuivies ? ` · ${step.heuresSuivies} h` : ''}{step.statut === 'SUIVIE' ? step.confirmee ? ' · confirmée par l’entreprise' : ' · à confirmer par l’entreprise' : ''}</p>
      <p>{step.indicateur} : départ {number(step.valeurDepart)}, cible {number(step.valeurCible)}, {step.valeurMesuree && step.dateMesure
        ? `mesuré ${number(step.valeurMesuree)} le ${day(step.dateMesure)} (${PROOFS.find(([code]) => code === step.preuve)?.[1].toLowerCase()}), soit ${number(step.progressionPct ?? '0')} % du chemin prévu`
        : 'pas encore mesuré'}</p>
      {actions?.(step)}
    </section>)}
    {children}
  </article>;
}
