'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import SupportPlanCard, { PROOFS, type SupportPlan, type SupportStep } from '../../_shared/SupportPlanCard';
import portal from '../../entrepreneur/portal.module.css';

type Training = { id: string; titre: string; dureeHeures: number };
const BASE = '/api/agent/accompagnement';
const decimal = (value: FormDataEntryValue | null) => String(value ?? '').replace(/\s/g, '').replace(',', '.');

export default function AgentSupportPage() {
  const [data, setData] = useState<{ plans: SupportPlan[]; formations: Training[] } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setData(await clientApi(`${BASE}/assigned`)); }, []);
  useEffect(() => { load().catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>, path: string, body: (values: FormData) => object, done: string) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setMessage('');
    try {
      await clientApi(`${BASE}${path}`, { method: 'POST', body: JSON.stringify(body(new FormData(form))) });
      form.reset(); await load(); setMessage(done);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }
  const field = (id: string, name: string, label: string, type = 'text', required = true) => <div className={portal.field}><label htmlFor={`${name}-${id}`}>{label}</label><input id={`${name}-${id}`} name={name} type={type} required={required} maxLength={200} /></div>;

  const actions = (step: SupportStep) => step.statut === 'PREVUE' ? <form aria-label="Participation" onSubmit={(event) => void submit(event, `/steps/${step.id}/attendance`, (values) => {
    const hours = String(values.get('heures') ?? '').trim();
    return { present: values.get('present') === 'oui', dateSeance: values.get('dateSeance'), ...(hours ? { heures: Number(hours) } : {}) };
  }, 'Participation enregistrée.')}>
    <div className={portal.formGrid}><div className={portal.field}><label htmlFor={`present-${step.id}`}>Présence</label><select id={`present-${step.id}`} name="present"><option value="oui">Présente</option><option value="non">Absente</option></select></div>
      {field(step.id, 'dateSeance', 'Date de la séance', 'date')}{field(step.id, 'heures', 'Heures suivies', 'number', false)}</div>
    <Button type="submit" loading={busy}>Enregistrer la participation</Button></form>
    : step.statut === 'SUIVIE' && !step.valeurMesuree ? <form aria-label="Résultat" onSubmit={(event) => void submit(event, `/steps/${step.id}/measure`, (values) => ({ valeur: decimal(values.get('valeur')), dateMesure: values.get('dateMesure'), preuve: values.get('preuve') }), 'Résultat enregistré.')}>
      <div className={portal.formGrid}>{field(step.id, 'valeur', 'Valeur mesurée')}{field(step.id, 'dateMesure', 'Date de la mesure', 'date')}
        <div className={portal.field}><label htmlFor={`preuve-${step.id}`}>Preuve</label><select id={`preuve-${step.id}`} name="preuve">{PROOFS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div></div>
      <Button type="submit" loading={busy}>Enregistrer le résultat</Button></form> : null;

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Espace Agent', href: '/agent/tableau-de-bord' }, { label: 'Accompagnement' }]} />
    <p className={portal.eyebrow}>Après le financement</p>
    <h1 className={portal.title}>Plans d’accompagnement</h1>
    <p className={portal.lead}>Les entreprises que vous suivez. Aucun résultat n’entre dans une décision de financement.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {data?.plans.length === 0 ? <p>Aucun plan ne vous est confié.</p> : null}
    {data?.plans.map((plan) => <SupportPlanCard key={plan.id} plan={plan} actions={plan.statut === 'OUVERT' ? actions : undefined}>
      {plan.statut === 'OUVERT' ? <form aria-label="Prévoir une formation" onSubmit={(event) => void submit(event, `/${plan.id}/steps`, (values) => ({
        formationId: values.get('formationId'), datePrevue: values.get('datePrevue'), indicateur: values.get('indicateur'), valeurDepart: decimal(values.get('valeurDepart')), valeurCible: decimal(values.get('valeurCible')),
      }), 'Formation prévue.')}>
        <h3>Prévoir une formation</h3>
        <div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor={`formation-${plan.id}`}>Formation</label><select id={`formation-${plan.id}`} name="formationId" required><option value="">Choisir</option>{data.formations.map((item) => <option key={item.id} value={item.id}>{item.titre} ({item.dureeHeures} h)</option>)}</select></div>
          {field(plan.id, 'datePrevue', 'Date prévue', 'date')}{field(plan.id, 'indicateur', 'Ce qui sera mesuré')}{field(plan.id, 'valeurDepart', 'Valeur de départ')}{field(plan.id, 'valeurCible', 'Valeur visée')}
        </div>
        <Button type="submit" loading={busy}>Ajouter au plan</Button></form> : null}
    </SupportPlanCard>)}
  </main>;
}
