'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import SupportPlanCard, { type SupportPlan } from '../../_shared/SupportPlanCard';
import portal from '../../entrepreneur/portal.module.css';

type Choice = { id: string; nom: string };
type Overview = {
  plans: SupportPlan[];
  formations: { id: string; titre: string; objectif: string; dureeHeures: number; format: string; actif: boolean }[];
  /** Null for a read-only role, which sees the totals and the catalogue. */
  choix: { financements: Choice[]; agents: Choice[] } | null;
  synthese: { formation: string; prevues: number; suivies: number; absences: number; confirmees: number; heures: number; mesurees: number; atteintes: number }[];
};
const BASE = '/api/direction/accompagnement';
const FORMATS: Record<string, string> = { PRESENTIEL: 'Présentiel', DISTANCE: 'À distance', MIXTE: 'Mixte' };

export default function SupportPlansPage() {
  const [view, setView] = useState<Overview | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setView(await clientApi<Overview>(BASE)); }, []);
  useEffect(() => { load().catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, [load]);

  async function post(path: string, body: object, done: string, form?: HTMLFormElement) {
    setBusy(true); setMessage('');
    try { await clientApi(`${BASE}${path}`, { method: 'POST', body: JSON.stringify(body) }); form?.reset(); await load(); setMessage(done); } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }
  const submit = (path: string, done: string) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget));
    if ('dureeHeures' in values) values.dureeHeures = Number(values.dureeHeures);
    void post(path, values, done, event.currentTarget);
  };
  const options = (items: Choice[]) => items.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>);

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Direction', href: '/direction/tableau-de-bord' }, { label: 'Accompagnement' }]} />
    <p className={portal.eyebrow}>Après le financement</p>
    <h1 className={portal.title}>Formations et accompagnement</h1>
    <p className={portal.lead}>Chaque formation appartient à un plan, avec un objectif mesurable. Aucun résultat n’entre dans une décision de financement.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {view ? <>
      {view.choix ? <form className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-label="Ouvrir un plan" onSubmit={submit('', 'Plan ouvert.')}><h2>Ouvrir un plan</h2>
        <div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor="plan-financing">Financement</label><select id="plan-financing" name="financementId" required><option value="">Choisir</option>{options(view.choix.financements)}</select></div>
          <div className={portal.field}><label htmlFor="plan-agent">Agent</label><select id="plan-agent" name="agentId" required><option value="">Choisir</option>{options(view.choix.agents)}</select></div>
          <div className={portal.field}><label htmlFor="plan-goal">Objectif du plan</label><input id="plan-goal" name="objectif" required minLength={3} maxLength={500} /></div>
        </div><Button type="submit" loading={busy}>Ouvrir le plan</Button></form> : null}
      {view.plans.map((plan) => <SupportPlanCard key={plan.id} plan={plan}>
        {plan.statut === 'OUVERT' ? <form aria-label="Clore le plan" onSubmit={submit(`/${plan.id}/close`, 'Plan clos.')}>
          <div className={portal.field}><label htmlFor={`bilan-${plan.id}`}>Bilan</label><textarea id={`bilan-${plan.id}`} name="bilan" required minLength={3} maxLength={1000} /></div>
          <Button type="submit" variant="outline" loading={busy}>Clore le plan</Button></form> : null}
      </SupportPlanCard>)}
      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Résultats par formation">
        <table className={portal.table}><caption>Résultats par formation, toutes entreprises réunies</caption><thead><tr><th>Formation</th><th>Prévues</th><th>Suivies</th><th>Absences</th><th>Confirmées</th><th>Heures</th><th>Objectifs atteints sur mesurés</th></tr></thead>
          <tbody>{view.synthese.map((row) => <tr key={row.formation}><td>{row.formation}</td><td>{row.prevues}</td><td>{row.suivies}</td><td>{row.absences}</td><td>{row.confirmees}</td><td>{row.heures}</td><td>{row.mesurees ? `${row.atteintes} sur ${row.mesurees}` : 'non mesuré'}</td></tr>)}</tbody></table>
        {view.choix ? <a className={portal.secondary} href={`${BASE}/export`} download>Exporter en CSV</a> : null}
      </section>
      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="catalogue"><h2 id="catalogue">Catalogue</h2>
        {view.formations.map((item) => <p key={item.id}><strong>{item.titre}</strong> · {item.dureeHeures} h · {FORMATS[item.format]} · {item.objectif} {view.choix ? <Button variant="outline" loading={busy} ariaLabel={`${item.actif ? 'Retirer' : 'Remettre'} : ${item.titre}`} onClick={() => void post(`/trainings/${item.id}/state`, { actif: !item.actif }, 'Catalogue mis à jour.')}>{item.actif ? 'Retirer' : 'Remettre'}</Button> : null}</p>)}
        {view.choix ? <form aria-label="Ajouter une formation" onSubmit={submit('/trainings', 'Formation ajoutée.')}>
          <div className={portal.formGrid}>
            <div className={portal.field}><label htmlFor="training-title">Titre</label><input id="training-title" name="titre" required minLength={3} maxLength={150} /></div>
            <div className={portal.field}><label htmlFor="training-goal">Ce qu’elle apporte</label><input id="training-goal" name="objectif" required minLength={3} maxLength={500} /></div>
            <div className={portal.field}><label htmlFor="training-hours">Durée (heures)</label><input id="training-hours" name="dureeHeures" type="number" min={1} max={500} required /></div>
            <div className={portal.field}><label htmlFor="training-format">Format</label><select id="training-format" name="format">{Object.entries(FORMATS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          </div><Button type="submit" loading={busy}>Ajouter au catalogue</Button></form> : null}
      </section>
    </> : null}
  </main>;
}
