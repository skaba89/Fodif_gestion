import portal from '../entrepreneur/portal.module.css';

export type CashFlowMonth = {
  mois: string; source: string; soldeDebut: string; encaissements: string; decaissements: string; soldeFin: string; complet: boolean; arreteAt: string;
};
const SOURCES: Record<string, string> = { MANUEL: 'Saisie par la PME', KORA_FICTIF: 'Kora Finance (données fictives)' };
// The decimal string is shown as received: no float is involved.
const amount = (value: string) => value.replace(/\.00$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))(?<!,\d*)/g, ' ');

export default function CashFlowTable({ mois, moisManquants }: { mois: CashFlowMonth[]; moisManquants: string[] }) {
  return <>
    <p>{moisManquants.length ? `Mois complets manquants sur les six derniers : ${moisManquants.join(', ')}.` : 'Les six derniers mois sont complets.'}</p>
    {mois.length ? <div className={portal.tableCard} tabIndex={0} role="region" aria-label="Trésorerie mensuelle">
      <table className={portal.table}><thead><tr><th>Mois</th><th>Source</th><th>Solde de début</th><th>Encaissements</th><th>Décaissements</th><th>Solde de fin</th><th>Arrêté au</th></tr></thead>
        <tbody>{mois.map((month) => <tr key={`${month.mois}-${month.source}`}><td>{month.mois}{month.complet ? '' : ' (en cours)'}</td><td>{SOURCES[month.source] ?? month.source}</td><td>{amount(month.soldeDebut)}</td><td>{amount(month.encaissements)}</td><td>{amount(month.decaissements)}</td><td>{amount(month.soldeFin)}</td><td>{new Date(month.arreteAt).toLocaleDateString('fr-FR')}</td></tr>)}</tbody></table>
    </div> : <p>Aucune donnée de trésorerie.</p>}
  </>;
}
