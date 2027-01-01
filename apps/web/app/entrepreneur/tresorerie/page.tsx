'use client';

import { FormEvent, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import CashFlowTable, { type CashFlowMonth } from '../../_shared/CashFlowTable';
import portal from '../portal.module.css';

type View = { partageDisponible: boolean; consentement: { donneAt: string; derniereLectureAt: string | null } | null; mois: CashFlowMonth[]; moisManquants: string[] };
const BASE = '/api/pme/tresorerie';
const EMPTY = { mois: '', soldeDebut: '', encaissements: '', decaissements: '', soldeFin: '' };
const LABELS = { soldeDebut: 'Solde de début (GNF)', encaissements: 'Encaissements (GNF)', decaissements: 'Décaissements (GNF)', soldeFin: 'Solde de fin (GNF)' } as const;

export default function CashFlowPage() {
  const [view, setView] = useState<View | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { clientApi<View>(BASE).then(setView).catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, []);

  async function post(path: string, success: string, body?: unknown) {
    setBusy(true); setMessage('');
    try {
      setView(await clientApi<View>(`${BASE}/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined }));
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Opération impossible');
      return false;
    } finally { setBusy(false); }
  }
  async function enter(event: FormEvent) {
    event.preventDefault();
    const clean = (value: string) => value.replace(/\s/g, '').replace(',', '.');
    if (await post('months', 'Mois enregistré.', {
      mois: form.mois, soldeDebut: clean(form.soldeDebut), encaissements: clean(form.encaissements), decaissements: clean(form.decaissements), soldeFin: clean(form.soldeFin),
    })) setForm(EMPTY);
  }

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'PME', href: '/entrepreneur' }, { label: 'Trésorerie' }]} />
    <p className={portal.eyebrow}>Mon entreprise</p>
    <h1 className={portal.title}>Trésorerie mensuelle</h1>
    <p className={portal.lead}>Facultatif. Ces totaux aident l’agent à comprendre votre activité. Ne pas en fournir n’entraîne aucun refus automatique.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {view ? <>
      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="cash-months">
        <h2 id="cash-months">Mes totaux</h2>
        <CashFlowTable mois={view.mois} moisManquants={view.moisManquants} />
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="cash-share">
        <h2 id="cash-share">Partage depuis Kora Finance</h2>
        {view.partageDisponible || view.consentement ? <p><strong>Démonstration : les chiffres sont fictifs, aucun lien réel avec Kora Finance n’existe.</strong></p> : null}
        {view.consentement ? <>
          <p>Partage autorisé le {new Date(view.consentement.donneAt).toLocaleDateString('fr-FR')}. {view.consentement.derniereLectureAt ? `Dernière lecture : ${new Date(view.consentement.derniereLectureAt).toLocaleString('fr-FR')}.` : 'Aucune lecture effectuée.'}</p>
          <div className={portal.buttonRow}>
            <Button loading={busy} onClick={() => void post('synchronise', 'Totaux mis à jour.')}>Lire mes totaux</Button>
            <Button variant="outline" loading={busy} onClick={() => void post('revoke', 'Partage retiré. Les totaux reçus ont été supprimés.')}>Retirer mon accord</Button>
          </div>
        </> : view.partageDisponible ? <form onSubmit={(event) => { event.preventDefault(); void post('consent', 'Partage autorisé.').then((done) => { if (done) setAccepted(false); }); }}>
          <p>Seuls des totaux mensuels sont lus : soldes, encaissements et décaissements. Aucune opération, aucun nom de client et aucun numéro de compte. Les agents du FODIP qui traitent vos dossiers peuvent les consulter. Vous pouvez retirer votre accord à tout moment : les totaux reçus sont alors supprimés.</p>
          <p><label><input type="checkbox" required checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /> J’autorise cette lecture pour mon entreprise</label></p>
          <div className={portal.buttonRow}><Button type="submit" loading={busy}>Autoriser le partage</Button></div>
        </form> : <p>Le partage n’est pas disponible. Utilisez la saisie manuelle.</p>}
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="cash-manual">
        <h2 id="cash-manual">Saisie manuelle</h2>
        <form onSubmit={enter}><div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor="cash-month">Mois (AAAA-MM)</label><input id="cash-month" required pattern="\d{4}-(0[1-9]|1[0-2])" placeholder="2026-12" value={form.mois} onChange={(event) => setForm((current) => ({ ...current, mois: event.target.value }))} /></div>
          {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((key) => <div className={portal.field} key={key}><label htmlFor={`cash-${key}`}>{LABELS[key]}</label><input id={`cash-${key}`} required inputMode="decimal" value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} /></div>)}
        </div><div className={portal.buttonRow}><Button type="submit" loading={busy}>Enregistrer le mois</Button></div></form>
      </section>
    </> : null}
  </main>;
}
