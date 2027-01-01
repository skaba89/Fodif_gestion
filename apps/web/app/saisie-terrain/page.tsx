'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, clientApi } from '../../lib/client-api';
import { deriveKey, type DraftInfo, keepPageOffline, listDrafts, openDrafts, purgeDrafts, removeDraft, saveDraft } from '../../lib/field-drafts';
import { MAX_PHOTOS, photoForm, reducePhoto } from '../../lib/field-photos';
import AccountPageHeader from '../_shared/AccountPageHeader';
import Button from '../_shared/Button';
import portal from '../entrepreneur/portal.module.css';

type Form = Record<'dateVisite' | 'periode' | 'nombreEmployes' | 'emploisFemmes' | 'emploisCrees' | 'preuveEmploi' | 'chiffreAffaires' | 'preuveCa' | 'productionLocale' | 'preuveProduction' | 'commentaire', string> & { consentement: boolean };
type Report = { [K in Exclude<keyof Form, 'consentement'>]: string | number | null } & { revision: number; photos?: string[] };
type Visit = { id: string; statut: string; revision: number; objet: string; motif: string | null; datePrevue: string; numeroFinancement: string; raisonSociale: string; rapport: Report | null };
/** Exactly what is encrypted: the form and the few labels needed to recognise the visit offline. */
type Draft = { id: string; revision: number; cle: string; libelle: string; form: Form; photos?: string[]; accordPhotos?: boolean };

const EMPTY: Form = { dateVisite: '', periode: '', nombreEmployes: '', emploisFemmes: '', emploisCrees: '', preuveEmploi: '', chiffreAffaires: '', preuveCa: '', productionLocale: '', preuveProduction: '', commentaire: '', consentement: false };
const STATUS: Record<string, string> = { PLANIFIEE: 'À réaliser', TRANSMISE: 'Transmise, en attente de contrôle', A_CORRIGER: 'À corriger' };
const PROOFS = [['DECLARATION', 'Déclaration de l’entreprise'], ['DOCUMENT_VU', 'Document consulté'], ['CONSTAT', 'Constat sur place']];
const title = (visit: Visit) => `${visit.raisonSociale} · ${visit.numeroFinancement}`;
const day = (value: string) => value.split('-').reverse().join('/');

// The consent belongs to one report: it is asked again each time.
function formOf(report: Report | null): Form {
  if (!report) return EMPTY;
  return { ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, String(report[key as keyof Report] ?? '')])), consentement: false } as unknown as Form;
}

function payload(draft: Draft) {
  const { consentement, ...fields } = draft.form;
  const numbers = new Set(['nombreEmployes', 'emploisFemmes', 'emploisCrees']);
  const filled = Object.entries(fields).map(([key, value]) => [key, key === 'commentaire' ? value.trim() : value.replace(/\s/g, '').replace(',', '.')]).filter(([, value]) => value);
  return { ...Object.fromEntries(filled.map(([key, value]) => [key, numbers.has(key) ? Number(value) : value])), consentement, revision: draft.revision, cle: draft.cle, photos: draft.photos?.length ?? 0, accordPhotos: Boolean(draft.photos?.length && draft.accordPhotos) };
}

export default function FieldEntryPage() {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [ready, setReady] = useState(false);
  const [owner, setOwner] = useState('');
  const [onDevice, setOnDevice] = useState<DraftInfo[]>([]);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [code, setCode] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [conflict, setConflict] = useState<Draft | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const user = await clientApi<{ sub: string }>('/api/session/me');
      const mine = await clientApi<Visit[]>('/api/agent/visites');
      setOwner(user.sub); setVisits(mine); setOffline(false);
      setOnDevice(await listDrafts(user.sub));
      return mine;
    } catch (error) {
      if (error instanceof ApiError) { setMessage(error.message); return null; }
      const kept = await listDrafts().catch(() => []);
      setOffline(true); setOnDevice(kept); setOwner((current) => current || kept[0]?.owner || '');
      return null;
    }
  }, []);

  useEffect(() => {
    void load();
    keepPageOffline().then(setReady, () => undefined);
    const retry = () => { void load(); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [load]);

  async function guard(work: () => Promise<void>) {
    setBusy(true); setMessage('');
    try { await work(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Opération impossible'); } finally { setBusy(false); }
  }

  function unlock(event: FormEvent) {
    event.preventDefault();
    void guard(async () => {
      if (code.length < 8) throw new Error('Le code doit contenir au moins 8 caractères.');
      const derived = await deriveKey(code);
      try { setDrafts(await openDrafts<Draft>(derived)); } catch { throw new Error('Code incorrect : les brouillons restent verrouillés.'); }
      setKey(derived); setCode('');
    });
  }

  async function store(draft: Draft) {
    if (!key) throw new Error('Saisissez d’abord votre code.');
    await saveDraft(key, owner, draft.id, draft);
    setDrafts((current) => [...current.filter((item) => item.id !== draft.id), draft]);
    setOnDevice(await listDrafts());
  }
  async function forget(id: string) {
    await removeDraft(id);
    setDrafts((current) => current.filter((item) => item.id !== id));
    setOnDevice(await listDrafts());
    setEditing(null); setConflict(null);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    void guard(async () => {
      // New content, new key: only an unchanged draft sent again is the same report.
      await store({ ...editing, cle: crypto.randomUUID() });
      setEditing(null);
      setMessage('Brouillon chiffré et enregistré sur cet appareil. Il n’est pas encore transmis.');
    });
  }

  async function send(draft: Draft) {
    await guard(async () => {
      try {
        // Photos first: the report is accepted only when all of them have arrived.
        for (const [index, photo] of (draft.photos ?? []).entries()) {
          await clientApi(`/api/agent/visites/${draft.id}/photos`, { method: 'POST', body: photoForm(photo, draft.cle, index + 1) });
        }
        await clientApi(`/api/agent/visites/${draft.id}/report`, { method: 'POST', body: JSON.stringify(payload(draft)) });
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) { await load(); setConflict(draft); }
        if (error instanceof ApiError) throw error;
        setOffline(true);
        throw new Error('Pas de connexion. Le brouillon est conservé : renvoyez-le plus tard, il ne sera enregistré qu’une fois.');
      }
      await forget(draft.id);
      setMessage('Rapport transmis. Il sera contrôlé par la Direction.');
      await load();
    });
  }

  function addPhoto(files: FileList | null) {
    if (files?.[0]) void guard(async () => {
      const photo = await reducePhoto(files[0]);
      setEditing((current) => current && { ...current, photos: [...(current.photos ?? []), photo].slice(0, MAX_PHOTOS) });
    });
  }

  const open = (visit: Visit) => setEditing(drafts.find((item) => item.id === visit.id) ?? { id: visit.id, revision: visit.revision, cle: '', libelle: title(visit), form: formOf(visit.rapport) });
  const set = (name: keyof Form) => (event: { target: { value: string } }) => setEditing((current) => current && { ...current, form: { ...current.form, [name]: event.target.value } });
  const input = (name: Exclude<keyof Form, 'consentement'>, label: string, type = 'text', required = false) => <div className={portal.field}><label htmlFor={`field-${name}`}>{label}</label><input id={`field-${name}`} type={type} inputMode={type === 'text' ? 'decimal' : undefined} required={required} value={editing?.form[name] ?? ''} onChange={set(name)} /></div>;
  const proof = (name: 'preuveEmploi' | 'preuveCa' | 'preuveProduction', label: string) => <div className={portal.field}><label htmlFor={`field-${name}`}>{label}</label><select id={`field-${name}`} value={editing?.form[name] ?? ''} onChange={set(name)}><option value="">Aucune</option>{PROOFS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>;
  const server = conflict && visits?.find((visit) => visit.id === conflict.id);
  const orphans = drafts.filter((draft) => !visits?.some((visit) => visit.id === draft.id));

  return <div className={portal.shell}><a href="#main-content" className="skip-link">Aller au contenu principal</a><AccountPageHeader homeHref="/agent/tableau-de-bord" subtitle="Visites de terrain" />
    <main id="main-content" tabIndex={-1} className={portal.main}>
      <p className={portal.eyebrow}>Suivi d’impact</p>
      <h1 className={portal.title}>Visites de terrain</h1>
      <p className={portal.lead}>Saisissez votre rapport même sans connexion, puis transmettez-le au retour du réseau.</p>
      <p data-testid="field-state">{offline ? 'Hors ligne : seuls vos brouillons sont disponibles.' : ready ? 'Page disponible hors ligne sur cet appareil.' : 'Préparation de l’usage hors ligne…'}</p>
      {offline ? <Button variant="outline" loading={busy} onClick={() => void guard(async () => { await load(); })}>Réessayer la connexion</Button> : null}
      {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}

      {!key ? <form className={`${portal.card} ${portal.formCard} ${portal.section}`} onSubmit={unlock}>
        <h2>{onDevice.length ? `${onDevice.length} brouillon(s) verrouillé(s)` : 'Protéger vos brouillons'}</h2>
        <p>{onDevice.length ? 'Saisissez le code choisi sur cet appareil.' : 'Choisissez un code d’au moins 8 caractères. Il n’est enregistré nulle part : sans lui, un brouillon est perdu.'}</p>
        <div className={portal.field}><label htmlFor="field-code">Code de protection</label><input id="field-code" type="password" autoComplete="off" minLength={8} required value={code} onChange={(event) => setCode(event.target.value)} /></div>
        <div className={portal.buttonRow}><Button type="submit" loading={busy}>Déverrouiller</Button>
          {onDevice.length ? <Button variant="destructive" onClick={() => { if (window.confirm('Effacer tous les brouillons de cet appareil ?')) void guard(async () => { await purgeDrafts(); setOnDevice([]); }); }}>Code oublié : effacer les brouillons</Button> : null}</div>
      </form> : null}

      {conflict ? <section className={`${portal.card} ${portal.formCard} ${portal.section}`} role="region" aria-label="Conflit">
        <h2>Deux versions pour {conflict.libelle}</h2>
        {server ? <>
          <p>Version déjà transmise : visite du {server.rapport ? day(String(server.rapport.dateVisite)) : '—'}, {server.rapport?.nombreEmployes ?? '—'} employés, chiffre d’affaires {server.rapport?.chiffreAffaires ?? '—'} GNF.</p>
          <p>Votre brouillon : visite du {day(conflict.form.dateVisite)}, {conflict.form.nombreEmployes || '—'} employés, chiffre d’affaires {conflict.form.chiffreAffaires || '—'} GNF.</p>
        </> : <p>Cette visite est terminée ou ne vous est plus confiée. Votre brouillon ne peut plus être transmis.</p>}
        <div className={portal.buttonRow}>
          {server ? <Button loading={busy} onClick={() => void guard(async () => { await store({ ...conflict, revision: server.revision, cle: crypto.randomUUID() }); setConflict(null); setMessage('Votre version remplacera l’autre à la prochaine transmission. L’historique garde les deux.'); })}>Garder ma version</Button> : null}
          <Button variant="outline" loading={busy} onClick={() => void guard(() => forget(conflict.id))}>Abandonner mon brouillon</Button>
        </div>
      </section> : null}

      {editing ? <form className={`${portal.card} ${portal.formCard} ${portal.section}`} onSubmit={save} aria-label="Rapport de visite">
        <h2>{editing.libelle}</h2>
        <div className={portal.formGrid}>
          {input('dateVisite', 'Date de la visite', 'date', true)}{input('periode', 'Période mesurée, arrêtée au', 'date', true)}
          {input('nombreEmployes', 'Nombre d’employés')}{input('emploisFemmes', 'Dont femmes')}{input('emploisCrees', 'Emplois créés')}{proof('preuveEmploi', 'Preuve pour les emplois')}
          {input('chiffreAffaires', 'Chiffre d’affaires (GNF)')}{proof('preuveCa', 'Preuve pour le chiffre d’affaires')}
          {input('productionLocale', 'Production locale (GNF)')}{proof('preuveProduction', 'Preuve pour la production')}
          <div className={portal.field}><label htmlFor="field-commentaire">Observations, sans nom de personne</label><textarea id="field-commentaire" maxLength={2000} value={editing.form.commentaire} onChange={set('commentaire')} /></div>
        </div>
        <h3>Photos ({editing.photos?.length ?? 0} sur {MAX_PHOTOS})</h3>
        <p>Évitez tout visage et tout document personnel. La position et la date de la photo sont retirées.{visits?.find((visit) => visit.id === editing.id)?.rapport?.photos?.length ? ' Les photos de la version déjà transmise ne sont pas reprises : ajoutez-les de nouveau.' : ''}</p>
        {editing.photos?.map((photo, index) => <figure key={photo.slice(-60) + index} style={{ margin: '0 0 1rem' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- encrypted draft content, never a URL */}
          <img src={photo} alt={`Photo ${index + 1} du brouillon`} style={{ maxWidth: '100%', maxHeight: 200 }} />
          <div className={portal.buttonRow}><Button variant="outline" onClick={() => setEditing((current) => current && { ...current, photos: current.photos?.filter((_, position) => position !== index) })}>Retirer la photo {index + 1}</Button></div>
        </figure>)}
        {(editing.photos?.length ?? 0) < MAX_PHOTOS ? <div className={portal.field}><label htmlFor="field-photo">Ajouter une photo</label><input id="field-photo" type="file" accept="image/*" disabled={busy} onChange={(event) => { addPhoto(event.target.files); event.target.value = ''; }} /></div> : null}
        {editing.photos?.length ? <p><label><input type="checkbox" required checked={editing.accordPhotos ?? false} onChange={(event) => { const { checked } = event.target; setEditing((current) => current && { ...current, accordPhotos: checked }); }} /> L’entreprise a accepté ces photos et aucune personne n’y est reconnaissable sans son accord</label></p> : null}
        <p><label><input type="checkbox" required checked={editing.form.consentement} onChange={(event) => { const { checked } = event.target; setEditing((current) => current && { ...current, form: { ...current.form, consentement: checked } }); }} /> L’entreprise a accepté la collecte de ces informations</label></p>
        <div className={portal.buttonRow}><Button type="submit" loading={busy}>Enregistrer le brouillon</Button><Button variant="outline" onClick={() => setEditing(null)}>Fermer</Button></div>
      </form> : null}

      {key && !editing ? <section className={portal.section} aria-label="Mes visites">
        {visits?.length === 0 && drafts.length === 0 ? <p>Aucune visite à réaliser.</p> : null}
        {(offline ? [] : visits ?? []).map((visit) => { const draft = drafts.find((item) => item.id === visit.id); return <article key={visit.id} className={`${portal.card} ${portal.formCard}`} data-testid="field-visit">
          <h2>{title(visit)}</h2><p>{STATUS[visit.statut]} · prévue le {day(visit.datePrevue)} · {visit.objet}</p>
          {visit.motif ? <p><strong>À corriger :</strong> {visit.motif}</p> : null}
          <div className={portal.buttonRow}><Button variant="outline" onClick={() => open(visit)}>{draft ? 'Modifier le brouillon' : 'Saisir le rapport'}</Button>
            {draft ? <><Button loading={busy} onClick={() => void send(draft)}>Transmettre</Button><Button variant="outline" onClick={() => { if (window.confirm('Effacer ce brouillon ?')) void guard(() => forget(draft.id)); }}>Effacer le brouillon</Button></> : null}</div>
        </article>; })}
        {(offline ? drafts : orphans).map((draft) => <article key={draft.id} className={`${portal.card} ${portal.formCard}`} data-testid="field-visit">
          <h2>{draft.libelle}</h2><p>{offline ? 'Brouillon enregistré sur cet appareil.' : 'Cette visite n’est plus à réaliser. Le brouillon ne sera pas transmis sans contrôle.'}</p>
          <div className={portal.buttonRow}><Button variant="outline" onClick={() => setEditing(draft)}>Modifier le brouillon</Button><Button loading={busy} onClick={() => void send(draft)}>Transmettre</Button></div>
        </article>)}
      </section> : null}
    </main></div>;
}
