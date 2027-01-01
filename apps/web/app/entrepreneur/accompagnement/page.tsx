'use client';

import { useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import SupportPlanCard, { type SupportPlan } from '../../_shared/SupportPlanCard';
import portal from '../portal.module.css';

const BASE = '/api/pme/accompagnement';

export default function CompanySupportPage() {
  const [plans, setPlans] = useState<SupportPlan[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setPlans(await clientApi<SupportPlan[]>(`${BASE}/me`)); }, []);
  useEffect(() => { load().catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, [load]);

  async function confirm(id: string) {
    setBusy(true); setMessage('');
    try { await clientApi(`${BASE}/steps/${id}/confirm`, { method: 'POST' }); await load(); setMessage('Participation confirmée.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Mon espace', href: '/entrepreneur' }, { label: 'Accompagnement' }]} />
    <p className={portal.eyebrow}>Après le financement</p>
    <h1 className={portal.title}>Mon accompagnement</h1>
    <p className={portal.lead}>Vos formations et vos objectifs. Ils n’entrent dans aucune décision de financement.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {plans?.length === 0 ? <p>Aucun plan d’accompagnement pour votre entreprise.</p> : null}
    {plans?.map((plan) => <SupportPlanCard key={plan.id} plan={plan} actions={(step) => step.statut === 'SUIVIE' && !step.confirmee ? <Button loading={busy} onClick={() => void confirm(step.id)}>Confirmer ma participation</Button> : null} />)}
  </main>;
}
