'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import portal from '../../entrepreneur/portal.module.css';

type Report = { dateVisite: string; periode: string; nombreEmployes: number | null; emploisFemmes: number | null; emploisCrees: number | null; preuveEmploi: string | null; chiffreAffaires: string | null; preuveCa: string | null; productionLocale: string | null; preuveProduction: string | null; commentaire: string | null; photos: string[] };
type Visit = { id: string; statut: string; revision: number; objet: string; motif: string | null; datePrevue: string; numeroFinancement: string; raisonSociale: string; agent: string; rapport: Report | null };
type Listing = { total: number; page: number; pages: number; visites: Visit[] };
type Choice = { id: string; nom: string };

const BASE = '/api/direction/visites';
const STATUS: Record<string, string> = { PLANIFIEE: 'Planifiée', TRANSMISE: 'À contrôler', A_CORRIGER: 'À corriger', VALIDEE: 'Validée', ANNULEE: 'Annulée' };
const PROOF: Record<string, string> = { DECLARATION: 'déclaration', DOCUMENT_VU: 'document consulté', CONSTAT: 'constat sur place' };
const EMPTY = { financementId: '', agentId: '', datePrevue: '', objet: '' };
const amount = (value: string) => value.replace(/\.00$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))(?<!,\d*)/g, ' ');
const day = (value: string) => value.split('-').reverse().join('/');

export default function FieldVisitsPage() {
  const [listing, setListing] = useState<Listing | null>(null);
  const [choices, setChoices] = useState<{ financements: Choice[]; agents: Choice[] } | null>(null);
  const [statut, setStatut] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (page = 1) => {
    setListing(await clientApi<Listing>(`${BASE}?${new URLSearchParams({ page: String(page), ...(statut ? { statut } : {}) })}`));
  }, [statut]);
  useEffect(() => { load().catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, [load]);
  useEffect(() => {
    // Read-only roles see the visits without the actions.
    clientApi<{ permissions?: string[] }>('/api/session/me').then(async (user) => {
      if (user.permissions?.includes('impact.manage')) setChoices(await clientApi(`${BASE}/choices`));
    }).catch(() => undefined);
  }, []);

  async function act(work: () => Promise<unknown>, done: string) {
    setBusy(true); setMessage('');
    try { await work(); setMessage(done); await load(listing?.page); } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }
  const post = (path: string, body: object) => clientApi(`${BASE}${path}`, { method: 'POST', body: JSON.stringify(body) });
  const decide = (visit: Visit, action: string, done: string) => void act(() => post(`/${visit.id}/${action}`, { revision: visit.revision, ...(action === 'validate' ? {} : { motif: reasons[visit.id] ?? '' }) }), done);
  function plan(event: FormEvent) {
    event.preventDefault();
    void act(async () => { await post('', form); setForm(EMPTY); }, 'Visite planifiée.');
  }
  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Direction', href: '/direction/tableau-de-bord' }, { label: 'Visites' }]} />
    <p className={portal.eyebrow}>Suivi d’impact</p>
    <h1 className={portal.title}>Visites de terrain</h1>
    <p className={portal.lead}>Un rapport ne compte dans les indicateurs d’impact qu’après votre validation.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {choices ? <form className={`${portal.card} ${portal.formCard} ${portal.section}`} onSubmit={plan} aria-label="Planifier une visite">
      <h2>Planifier une visite</h2>
      <div className={portal.formGrid}>
        <div className={portal.field}><label htmlFor="visit-financing">Financement</label><select id="visit-financing" required value={form.financementId} onChange={set('financementId')}><option value="">Choisir</option>{choices.financements.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></div>
        <div className={portal.field}><label htmlFor="visit-agent">Agent</label><select id="visit-agent" required value={form.agentId} onChange={set('agentId')}><option value="">Choisir</option>{choices.agents.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></div>
        <div className={portal.field}><label htmlFor="visit-date">Date prévue</label><input id="visit-date" type="date" required value={form.datePrevue} onChange={set('datePrevue')} /></div>
        <div className={portal.field}><label htmlFor="visit-purpose">Objet</label><input id="visit-purpose" required minLength={3} maxLength={300} value={form.objet} onChange={set('objet')} /></div>
      </div>
      <div className={portal.buttonRow}><Button type="submit" loading={busy}>Planifier</Button></div>
    </form> : null}

    <div className={`${portal.field} ${portal.section}`}><label htmlFor="visit-status">Statut</label><select id="visit-status" value={statut} onChange={(event) => setStatut(event.target.value)}><option value="">Tous</option>{Object.entries(STATUS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
    {listing ? <section className={portal.section} aria-label="Visites">
      <p>{listing.total} visite(s), page {listing.page} sur {listing.pages}</p>
      {listing.visites.map((visit) => <article key={visit.id} className={`${portal.card} ${portal.formCard}`} data-testid="visit">
        <h2>{visit.raisonSociale} · {visit.numeroFinancement}</h2>
        <p><strong>{STATUS[visit.statut]}</strong> · prévue le {day(visit.datePrevue)} · {visit.agent} · {visit.objet}</p>
        {visit.motif ? <p>Motif : {visit.motif}</p> : null}
        {visit.rapport ? <ul>
          <li>Visite du {day(visit.rapport.dateVisite)}, période arrêtée au {day(visit.rapport.periode)}, version {visit.revision}</li>
          {visit.rapport.preuveEmploi ? <li>Emplois : {visit.rapport.nombreEmployes ?? '—'} employés dont {visit.rapport.emploisFemmes ?? '—'} femmes, {visit.rapport.emploisCrees ?? '—'} créés ({PROOF[visit.rapport.preuveEmploi]})</li> : null}
          {visit.rapport.chiffreAffaires && visit.rapport.preuveCa ? <li>Chiffre d’affaires : {amount(visit.rapport.chiffreAffaires)} GNF ({PROOF[visit.rapport.preuveCa]})</li> : null}
          {visit.rapport.productionLocale && visit.rapport.preuveProduction ? <li>Production locale : {amount(visit.rapport.productionLocale)} GNF ({PROOF[visit.rapport.preuveProduction]})</li> : null}
          {visit.rapport.commentaire ? <li>{visit.rapport.commentaire}</li> : null}
          {visit.rapport.photos.length ? <li>{visit.rapport.photos.length} photo(s){choices ? '. Chaque consultation est tracée.' : ', visibles par la Direction seulement'}</li> : null}
        </ul> : null}
        {choices ? visit.rapport?.photos.map((photo, index) => shown.includes(photo)
          // eslint-disable-next-line @next/next/no-img-element -- private file, must not go through the image optimiser
          ? <p key={photo}><img src={`${BASE}/photos/${photo}`} alt={`Photo ${index + 1} de la visite, non décrite`} style={{ maxWidth: '100%', maxHeight: 480 }} onError={() => { setShown((current) => current.filter((item) => item !== photo)); setMessage('La photo ne peut pas être affichée.'); }} /></p>
          : <div key={photo} className={portal.buttonRow}><Button variant="outline" onClick={() => setShown((current) => [...current, photo])}>Voir la photo {index + 1}</Button></div>) : null}
        {choices && !['VALIDEE', 'ANNULEE'].includes(visit.statut) ? <>
          <div className={portal.field}><label htmlFor={`reason-${visit.id}`}>Motif du renvoi ou de l’annulation</label><input id={`reason-${visit.id}`} maxLength={500} value={reasons[visit.id] ?? ''} onChange={(event) => { const { value } = event.target; setReasons((current) => ({ ...current, [visit.id]: value })); }} /></div>
          <div className={portal.buttonRow}>
            {visit.statut === 'TRANSMISE' ? <><Button loading={busy} onClick={() => decide(visit, 'validate', 'Rapport validé et ajouté au suivi d’impact.')}>Valider</Button><Button variant="outline" loading={busy} onClick={() => decide(visit, 'return', 'Rapport renvoyé à l’agent.')}>Renvoyer à l’agent</Button></> : null}
            <Button variant="outline" loading={busy} onClick={() => decide(visit, 'cancel', 'Visite annulée.')}>Annuler la visite</Button>
          </div></> : null}
      </article>)}
      <div className={portal.buttonRow}><Button variant="outline" disabled={listing.page <= 1} onClick={() => void load(listing.page - 1)}>Page précédente</Button><Button variant="outline" disabled={listing.page >= listing.pages} onClick={() => void load(listing.page + 1)}>Page suivante</Button></div>
    </section> : null}
  </main>;
}
