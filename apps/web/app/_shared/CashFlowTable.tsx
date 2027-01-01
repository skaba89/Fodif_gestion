import portal from '../entrepreneur/portal.module.css';
import { exactAmount as amount } from './exactAmount';
import StatusBadge from './StatusBadge';

export type CashFlowMonth = {
  mois: string; source: string; soldeDebut: string; encaissements: string; decaissements: string; soldeFin: string; complet: boolean; arreteAt: string;
};
const FICTITIOUS = 'KORA_FICTIF';

export default function CashFlowTable({ mois, moisManquants }: { mois: CashFlowMonth[]; moisManquants: string[] }) {
  const fictitious = mois.some((month) => month.source === FICTITIOUS);
  return <>
    {fictitious ? <div className={portal.notice} role="note"><strong>Données fictives.</strong> Les lignes sur fond coloré sont inventées pour la démonstration. Elles ne viennent pas de Kora Finance et ne décrivent pas l’entreprise.</div> : null}
    <p>{moisManquants.length ? `Mois complets manquants sur les six derniers : ${moisManquants.join(', ')}` : 'Les six derniers mois sont complets'}{fictitious ? ' (données fictives comprises).' : '.'}</p>
    {mois.length ? <div className={portal.tableCard} tabIndex={0} role="region" aria-label="Trésorerie mensuelle">
      <table className={portal.table}><thead><tr><th>Mois</th><th>Source</th><th>Solde de début</th><th>Encaissements</th><th>Décaissements</th><th>Solde de fin</th><th>Arrêté au</th></tr></thead>
        <tbody>{mois.map((month) => <tr key={`${month.mois}-${month.source}`} style={month.source === FICTITIOUS ? { background: 'var(--warning-soft)' } : undefined}><td>{month.mois}{month.complet ? '' : ' (en cours)'}</td><td>{month.source === FICTITIOUS ? <StatusBadge tone="warning" label="Kora Finance (données fictives)" /> : month.source === 'MANUEL' ? 'Saisie par la PME' : month.source}</td><td>{amount(month.soldeDebut)}</td><td>{amount(month.encaissements)}</td><td>{amount(month.decaissements)}</td><td>{amount(month.soldeFin)}</td><td>{new Date(month.arreteAt).toLocaleDateString('fr-FR')}</td></tr>)}</tbody></table>
    </div> : <p>Aucune donnée de trésorerie.</p>}
  </>;
}
