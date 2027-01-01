'use client';

import { FormEvent, useEffect, useState } from 'react';
import { clientApi } from '../../lib/client-api';
import Breadcrumbs from './Breadcrumbs';
import Button from './Button';
import { humanizeCode } from './displayLabels';
import portal from '../entrepreneur/portal.module.css';
import GuaranteeClaims, { type Claim } from './GuaranteeClaims';

type Guarantee = {
  id: string; numeroGarantie: string; statut: string; numeroDossier: string; raisonSociale: string; programme: string; banque: string;
  montantPret: string; quotitePct: string; montantGaranti: string; montantPrime?: string | null; sourceReference: string;
  dateEffet: string; dateEcheance: string; echue: boolean; proposeePar?: string; appels: Claim[]; decideePar?: string | null; motifDecision?: string | null;
  liberationDemandeePar?: string | null; liberationMotif?: string | null; libereePar?: string | null;
};
type Overview = {
  items: Guarantee[]; dossiers?: { id: string; numeroDossier: string; raisonSociale: string; programme: string; montantApprouve: string }[];
  banques?: { id: string; nom: string }[]; synthese?: { proposees: number; engagees: number; montantEngage: string };
};

export type GuaranteeMode = 'direction' | 'bank' | 'read';
const EMPTY = { dossierId: '', banqueId: '', montantPret: '', quotitePct: '', montantPrime: '', sourceReference: '', dateEffet: '', dateEcheance: '' };
const amount = (value: string) => `${Number(value).toLocaleString('fr-FR')} GNF`;
const day = (value: string) => value.split('-').reverse().join('/');

export default function GuaranteeRegister({ base, mode, home }: { base: string; mode: GuaranteeMode; home: { label: string; href: string } }) {
  const manage = mode === 'direction';
  const [view, setView] = useState<Overview | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    clientApi<Overview>(base).then(setView).catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible'));
  }, [base]);

  async function send(path: string, success: string, body?: unknown) {
    setBusy(true); setMessage('');
    try {
      setView(await clientApi<Overview>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }));
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Opération impossible');
      return false;
    } finally { setBusy(false); }
  }

  async function propose(event: FormEvent) {
    event.preventDefault();
    const sent = await send(base, 'Garantie proposée. Un second acteur Direction doit la décider.', {
      ...form, montantPret: Number(form.montantPret), quotitePct: Number(form.quotitePct),
      montantPrime: form.montantPrime === '' ? null : Number(form.montantPrime),
    });
    if (sent) setForm(EMPTY);
  }

  async function decide(id: string, action: string, success: string) {
    if (await send(`${base}/${id}/${action}`, success, { motif: reasons[id] ?? '' })) setReasons((current) => ({ ...current, [id]: '' }));
  }

  const field = (key: keyof typeof EMPTY) => ({
    id: `guarantee-${key}`, value: form[key],
    onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  return <main className={portal.main}>
    <Breadcrumbs items={[home, { label: 'Garanties' }]} />
    <p className={portal.eyebrow}>Engagements</p>
    <h1 className={portal.title}>Garanties</h1>
    <p className={portal.lead}>Une garantie couvre une partie du prêt accordé par une banque. Elle engage l’enveloppe du programme sans créer de prêt ni de décaissement.</p>
    {view?.synthese ? <p>{view.synthese.engagees} garantie(s) engagée(s) pour {amount(view.synthese.montantEngage)} · {view.synthese.proposees} à décider</p> : null}
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}

    {manage ? <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="guarantee-form-title">
      <h2 id="guarantee-form-title">Proposer une garantie</h2>
      {view?.dossiers?.length === 0 ? <p>Aucun dossier approuvé par le comité n’attend de garantie.</p> : null}
      {view?.dossiers?.length ? <form onSubmit={propose}><div className={portal.formGrid}>
        <div className={portal.field}><label htmlFor="guarantee-dossierId">Dossier approuvé</label><select required {...field('dossierId')}><option value="">Choisir un dossier</option>{view.dossiers.map((item) => <option key={item.id} value={item.id}>{item.numeroDossier} · {item.raisonSociale} · {amount(item.montantApprouve)}</option>)}</select></div>
        <div className={portal.field}><label htmlFor="guarantee-banqueId">Banque prêteuse</label><select required {...field('banqueId')}><option value="">Choisir une banque</option>{view.banques?.map((bank) => <option key={bank.id} value={bank.id}>{bank.nom}</option>)}</select></div>
        <div className={portal.field}><label htmlFor="guarantee-montantPret">Montant du prêt (GNF)</label><input required type="number" min="0.01" step="0.01" {...field('montantPret')} /></div>
        <div className={portal.field}><label htmlFor="guarantee-quotitePct">Quotité garantie (%)</label><input required type="number" min="0.01" max="100" step="0.01" {...field('quotitePct')} /></div>
        <div className={portal.field}><label htmlFor="guarantee-montantPrime">Prime ou frais (GNF, facultatif)</label><input type="number" min="0" step="0.01" {...field('montantPrime')} /></div>
        <div className={portal.field}><label htmlFor="guarantee-sourceReference">Convention ou décision source</label><input required minLength={2} maxLength={500} {...field('sourceReference')} /></div>
        <div className={portal.field}><label htmlFor="guarantee-dateEffet">Date d’effet</label><input required type="date" {...field('dateEffet')} /></div>
        <div className={portal.field}><label htmlFor="guarantee-dateEcheance">Échéance</label><input required type="date" {...field('dateEcheance')} /></div>
      </div><div className={portal.buttonRow}><Button type="submit" loading={busy}>Proposer la garantie</Button></div></form> : null}
    </section> : null}

    <section className={portal.section} aria-labelledby="guarantee-list-title">
      <h2 id="guarantee-list-title">Registre</h2>
      {view?.items.length === 0 ? <p>Aucune garantie enregistrée.</p> : null}
      {view?.items.map((item) => <article className={`${portal.card} ${portal.formCard} ${portal.section}`} key={item.id} data-testid="guarantee">
        <h3>{item.numeroGarantie} · {humanizeCode(item.statut)}{item.echue ? ' · échéance dépassée' : ''}</h3>
        <p>{item.raisonSociale} · {item.numeroDossier} · {item.programme} · {item.banque}</p>
        <p><strong>{amount(item.montantGaranti)}</strong> garantis, soit {Number(item.quotitePct).toLocaleString('fr-FR')} % d’un prêt de {amount(item.montantPret)}{item.montantPrime != null ? ` · prime ${amount(item.montantPrime)}` : ''}</p>
        <p>Du {day(item.dateEffet)} au {day(item.dateEcheance)} · Source : {item.sourceReference}</p>
        {item.proposeePar ? <p>Proposée par {item.proposeePar}{item.decideePar ? ` · Décidée par ${item.decideePar} : ${item.motifDecision}` : ''}{item.liberationDemandeePar ? ` · Libération demandée par ${item.liberationDemandeePar} : ${item.liberationMotif}` : ''}{item.libereePar ? ` · Libérée par ${item.libereePar}` : ''}</p> : null}
        {manage && (item.statut === 'PROPOSEE' || item.statut === 'ENGAGEE') ? <>
          <div className={portal.field}><label htmlFor={`reason-${item.id}`}>Motif (5 caractères au moins)</label><input id={`reason-${item.id}`} maxLength={500} value={reasons[item.id] ?? ''} onChange={(event) => setReasons((current) => ({ ...current, [item.id]: event.target.value }))} /></div>
          <div className={portal.buttonRow}>
            {item.statut === 'PROPOSEE' ? <>
              <Button loading={busy} ariaLabel={`Engager la garantie ${item.numeroGarantie}`} onClick={() => void decide(item.id, 'engage', 'Garantie engagée.')}>Engager</Button>
              <Button variant="outline" loading={busy} ariaLabel={`Refuser la garantie ${item.numeroGarantie}`} onClick={() => void decide(item.id, 'refuse', 'Garantie refusée.')}>Refuser</Button>
            </> : <Button variant="outline" loading={busy} ariaLabel={`Demander la libération de ${item.numeroGarantie}`} onClick={() => void decide(item.id, 'release-request', 'Libération demandée. Un second acteur Direction doit la confirmer.')}>Demander la libération</Button>}
          </div>
        </> : null}
        {manage && item.statut === 'LIBERATION_DEMANDEE' ? <div className={portal.buttonRow}>
          <Button loading={busy} ariaLabel={`Confirmer la libération de ${item.numeroGarantie}`} onClick={() => void send(`${base}/${item.id}/release-confirm`, 'Garantie libérée.')}>Confirmer la libération</Button>
          <Button variant="outline" loading={busy} ariaLabel={`Annuler la demande de libération de ${item.numeroGarantie}`} onClick={() => void send(`${base}/${item.id}/release-cancel`, 'Demande de libération annulée.')}>Annuler la demande</Button>
        </div> : null}
        <GuaranteeClaims guaranteeId={item.id} engaged={item.statut === 'ENGAGEE'} claims={item.appels} base={base} mode={mode} busy={busy} send={send} />
      </article>)}
    </section>
  </main>;
}
