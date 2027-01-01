'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import { LINK_LABELS, TYPE_LABELS } from '../../../lib/directory-labels';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import portal from '../portal.module.css';

type Choice = { id: string; nom: string };
type Result = { id: string; type: string; titre: string; description: string; maillon: string; dateLimite: string | null; raisonSociale: string; region: string | null; secteur: string | null; estLaMienne: boolean };
type Search = { criteres: string; total: number; page: number; pages: number; resultats: Result[]; filtres: { regions: Choice[]; secteurs: Choice[] } };
type Own = {
  publications: { id: string; type: string; titre: string; description: string; maillon: string; contactEmail: string; dateLimite: string | null; statut: string; motif: string | null }[];
  relations: { id: string; statut: string; besoin: string; aDecider: boolean; autreEntreprise: string; contactEmail: string | null }[];
};

const BASE = '/api/pme/annuaire';
const STATUS: Record<string, string> = { SOUMISE: 'En attente de contrôle', PUBLIEE: 'Publiée', REFUSEE: 'Refusée', RETIREE: 'Retirée' };
const RELATION: Record<string, string> = { PROPOSEE: 'En attente de réponse', ACCEPTEE: 'Acceptée', DECLINEE: 'Déclinée' };
const FILTERS = { type: 'BESOIN', maillon: '', regionId: '', secteurId: '', q: '' };
const FORM = { type: 'FICHE', titre: '', description: '', maillon: '', contactEmail: '', dateLimite: '', accord: false };
const day = (value: string) => value.split('-').reverse().join('/');

export default function DirectoryPage() {
  const [search, setSearch] = useState<Search | null>(null);
  const [own, setOwn] = useState<Own | null>(null);
  const [filters, setFilters] = useState(FILTERS);
  const [form, setForm] = useState(FORM);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const find = useCallback(async (values: typeof FILTERS, page = 1) => {
    setSearch(await clientApi<Search>(`${BASE}?${new URLSearchParams(Object.entries({ ...values, page: String(page) }).filter(([, value]) => value))}`));
  }, []);
  const loadOwn = useCallback(async () => { setOwn(await clientApi<Own>(`${BASE}/me`)); }, []);
  useEffect(() => { Promise.all([find(FILTERS), loadOwn()]).catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, [find, loadOwn]);

  async function act(work: () => Promise<unknown>, done = '') {
    setBusy(true); setMessage('');
    try { await work(); setMessage(done); } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }
  const post = (path: string, body?: object) => clientApi(`${BASE}${path}`, { method: 'POST', body: body && JSON.stringify(body) });
  function submit(event: FormEvent) {
    event.preventDefault();
    const { type, dateLimite, ...content } = form;
    void act(async () => {
      await post(type === 'FICHE' ? '/me/profile' : '/me/needs', type === 'FICHE' ? content : { ...content, dateLimite });
      setForm(FORM); await loadOwn();
    }, 'Publication envoyée. Un agent la contrôle avant sa mise en ligne.');
  }
  function choose(type: string) {
    const profile = type === 'FICHE' ? own?.publications.find((item) => item.type === 'FICHE') : undefined;
    setForm({ ...FORM, type, ...(profile ? { titre: profile.titre, description: profile.description, maillon: profile.maillon, contactEmail: profile.contactEmail } : {}) });
  }
  const set = (key: keyof typeof FORM) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const filter = (key: keyof typeof FILTERS) => (event: { target: { value: string } }) => setFilters((current) => ({ ...current, [key]: event.target.value }));
  const options = (items: [string, string][]) => items.map(([value, name]) => <option key={value} value={value}>{name}</option>);
  const links = options(Object.entries(LINK_LABELS));

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Mon espace', href: '/entrepreneur' }, { label: 'Annuaire' }]} />
    <p className={portal.eyebrow}>Mise en relation</p>
    <h1 className={portal.title}>Annuaire des entreprises</h1>
    <p className={portal.lead}>Trouvez un fournisseur ou répondez à un besoin. Une mise en relation n’est pas un contrat et n’influence aucune demande de financement.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}

    <form className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-label="Recherche" onSubmit={(event) => { event.preventDefault(); void act(() => find(filters)); }}>
      <div className={portal.formGrid}>
        <div className={portal.field}><label htmlFor="search-type">Je cherche</label><select id="search-type" value={filters.type} onChange={filter('type')}><option value="BESOIN">Un besoin auquel répondre</option><option value="FICHE">Un fournisseur</option></select></div>
        <div className={portal.field}><label htmlFor="search-link">Activité</label><select id="search-link" value={filters.maillon} onChange={filter('maillon')}><option value="">Toutes</option>{links}</select></div>
        <div className={portal.field}><label htmlFor="search-region">Région</label><select id="search-region" value={filters.regionId} onChange={filter('regionId')}><option value="">Toutes</option>{options((search?.filtres.regions ?? []).map((item) => [item.id, item.nom]))}</select></div>
        <div className={portal.field}><label htmlFor="search-sector">Secteur</label><select id="search-sector" value={filters.secteurId} onChange={filter('secteurId')}><option value="">Tous</option>{options((search?.filtres.secteurs ?? []).map((item) => [item.id, item.nom]))}</select></div>
        <div className={portal.field}><label htmlFor="search-text">Mot recherché</label><input id="search-text" maxLength={100} value={filters.q} onChange={filter('q')} /></div>
      </div>
      <div className={portal.buttonRow}><Button type="submit" loading={busy}>Rechercher</Button></div>
    </form>
    {search ? <section className={portal.section} aria-label="Résultats">
      <p>{search.total} résultat(s). {search.criteres}</p>
      {search.resultats.map((item) => <article key={item.id} className={`${portal.card} ${portal.formCard}`} data-testid="directory-result">
        <h2>{item.titre}</h2><p>{item.raisonSociale} · {LINK_LABELS[item.maillon]} · {item.secteur ?? 'Secteur non renseigné'} · {item.region ?? 'Région non renseignée'}{item.dateLimite ? ` · avant le ${day(item.dateLimite)}` : ''}</p>
        <p>{item.description}</p>
        {item.type === 'BESOIN' && !item.estLaMienne ? <Button loading={busy} onClick={() => void act(async () => { await post(`/needs/${item.id}/interest`); await loadOwn(); }, 'Votre intérêt est transmis. L’entreprise décide de la suite.')}>Proposer mon entreprise</Button> : null}
      </article>)}
      <div className={portal.buttonRow}><Button variant="outline" disabled={search.page <= 1} onClick={() => void act(() => find(filters, search.page - 1))}>Page précédente</Button><Button variant="outline" disabled={search.page >= search.pages} onClick={() => void act(() => find(filters, search.page + 1))}>Page suivante</Button></div>
    </section> : null}

    {own ? <>
      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="own-relations"><h2 id="own-relations">Mes mises en relation</h2>
        {own.relations.length === 0 ? <p>Aucune mise en relation.</p> : null}
        {own.relations.map((item) => <div key={item.id} data-testid="directory-relation"><p><strong>{item.autreEntreprise}</strong> · {item.besoin} · {RELATION[item.statut]}{item.contactEmail ? ` · ${item.contactEmail}` : ''}</p>
          {item.aDecider && item.statut === 'PROPOSEE' ? <div className={portal.buttonRow}>
            <Button loading={busy} onClick={() => void act(async () => { await post(`/relations/${item.id}/decision`, { accepte: true }); await loadOwn(); }, 'Accepté : chaque entreprise voit l’adresse de contact de l’autre.')}>Accepter et partager mon contact</Button>
            <Button variant="outline" loading={busy} onClick={() => void act(async () => { await post(`/relations/${item.id}/decision`, { accepte: false }); await loadOwn(); }, 'Demande déclinée.')}>Décliner</Button></div> : null}</div>)}
      </section>
      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="own-publications"><h2 id="own-publications">Mes publications</h2>
        {own.publications.length === 0 ? <p>Votre entreprise n’apparaît pas dans l’annuaire.</p> : null}
        {own.publications.map((item) => <div key={item.id} data-testid="directory-own"><p><strong>{TYPE_LABELS[item.type]} : {item.titre}</strong> · {STATUS[item.statut]}{item.motif ? ` · ${item.motif}` : ''}</p>
          {item.statut !== 'RETIREE' ? <Button variant="outline" loading={busy} ariaLabel={`Retirer : ${item.titre}`} onClick={() => void act(async () => { await post(`/me/publications/${item.id}/withdraw`); await Promise.all([loadOwn(), find(filters)]); }, 'Publication retirée de l’annuaire.')}>Retirer</Button> : null}</div>)}
      </section>
      <form className={`${portal.card} ${portal.formCard} ${portal.section}`} onSubmit={submit} aria-label="Publier"><h2>Publier dans l’annuaire</h2>
        <div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor="publish-type">Type</label><select id="publish-type" value={form.type} onChange={(event) => choose(event.target.value)}><option value="FICHE">Fiche de mon entreprise</option><option value="BESOIN">Besoin d’achat</option></select></div>
          <div className={portal.field}><label htmlFor="publish-title">Titre</label><input id="publish-title" required minLength={3} maxLength={150} value={form.titre} onChange={set('titre')} /></div>
          <div className={portal.field}><label htmlFor="publish-link">Activité concernée</label><select id="publish-link" required value={form.maillon} onChange={set('maillon')}><option value="">Choisir</option>{links}</select></div>
          <div className={portal.field}><label htmlFor="publish-contact">Adresse e-mail professionnelle de contact</label><input id="publish-contact" type="email" required maxLength={255} value={form.contactEmail} onChange={set('contactEmail')} /></div>
          {form.type === 'BESOIN' ? <div className={portal.field}><label htmlFor="publish-date">Date limite</label><input id="publish-date" type="date" required value={form.dateLimite} onChange={set('dateLimite')} /></div> : null}
          <div className={portal.field}><label htmlFor="publish-text">Description, sans téléphone ni numéro de compte</label><textarea id="publish-text" required minLength={10} maxLength={1500} value={form.description} onChange={set('description')} /></div>
        </div>
        <p><label><input type="checkbox" required checked={form.accord} onChange={(event) => { const { checked } = event.target; setForm((current) => ({ ...current, accord: checked })); }} /> J’accepte que ce texte, le nom, la région et le secteur de mon entreprise soient visibles par les autres entreprises inscrites. Mon adresse n’est partagée qu’après une mise en relation acceptée. Je peux retirer la publication à tout moment.</label></p>
        {own.publications.some((item) => item.type === 'FICHE' && item.statut === 'PUBLIEE') && form.type === 'FICHE' ? <p>Modifier la fiche la retire de l’annuaire jusqu’au prochain contrôle.</p> : null}
        <div className={portal.buttonRow}><Button type="submit" loading={busy}>Envoyer au contrôle</Button></div>
      </form>
    </> : null}
  </main>;
}
