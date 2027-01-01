'use client';

import { useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import { LINK_LABELS, TYPE_LABELS } from '../../../lib/directory-labels';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import portal from '../../entrepreneur/portal.module.css';

type Pending = { id: string; type: string; titre: string; description: string; maillon: string; raisonSociale: string; region: string | null; secteur: string | null; version: number };
const BASE = '/api/agent/annuaire';

export default function DirectoryReviewPage() {
  const [items, setItems] = useState<Pending[] | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setItems(await clientApi<Pending[]>(BASE)); }, []);
  useEffect(() => { load().catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, [load]);

  async function decide(item: Pending, decision: 'PUBLIEE' | 'REFUSEE') {
    setBusy(true); setMessage('');
    try {
      await clientApi(`${BASE}/${item.id}`, { method: 'POST', body: JSON.stringify({ version: item.version, decision, motif: reasons[item.id] || undefined }) });
      await load();
      setMessage(decision === 'PUBLIEE' ? 'Publication mise en ligne.' : 'Publication refusée.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Espace Agent', href: '/agent/tableau-de-bord' }, { label: 'Annuaire' }]} />
    <p className={portal.eyebrow}>Mise en relation</p>
    <h1 className={portal.title}>Contrôle de l’annuaire</h1>
    <p className={portal.lead}>Vérifiez que le texte est exact, professionnel et sans donnée personnelle ou bancaire. Publier n’est pas une recommandation du FODIP.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {items?.length === 0 ? <p>Aucune publication à contrôler.</p> : null}
    {items?.map((item) => <article key={item.id} className={`${portal.card} ${portal.formCard} ${portal.section}`} data-testid="directory-pending">
      <h2>{TYPE_LABELS[item.type]} : {item.titre}</h2>
      <p>{item.raisonSociale} · {LINK_LABELS[item.maillon]} · {item.secteur ?? 'Secteur non renseigné'} · {item.region ?? 'Région non renseignée'}</p>
      <p>{item.description}</p>
      <div className={portal.field}><label htmlFor={`reason-${item.id}`}>Motif du refus</label><input id={`reason-${item.id}`} maxLength={500} value={reasons[item.id] ?? ''} onChange={(event) => { const { value } = event.target; setReasons((current) => ({ ...current, [item.id]: value })); }} /></div>
      <div className={portal.buttonRow}><Button loading={busy} onClick={() => void decide(item, 'PUBLIEE')}>Publier</Button><Button variant="outline" loading={busy} onClick={() => void decide(item, 'REFUSEE')}>Refuser</Button></div>
    </article>)}
  </main>;
}
