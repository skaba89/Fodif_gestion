'use client';

import { FormEvent, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Button from '../../_shared/Button';
import { humanizeCode } from '../../_shared/displayLabels';
import portal from '../../entrepreneur/portal.module.css';

type BankLine = {
  id: string; banque: string; referenceConvention: string; sourceReference: string; montant: string;
  effectiveFrom: string; effectiveTo?: string | null; statut: string; preparedByEmail: string; approvedByEmail?: string | null;
};
type BankLinesView = { items: BankLine[]; banques: { id: string; nom: string }[] };

const EMPTY = { partenaireBancaireId: '', referenceConvention: '', sourceReference: '', montant: '', effectiveFrom: '', effectiveTo: '' };
const day = (value: string) => value.split('-').reverse().join('/');

export default function BankLines({ programId }: { programId: string }) {
  const [view, setView] = useState<BankLinesView | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/direction/programmes/${programId}/bank-lines`;

  useEffect(() => {
    clientApi<BankLinesView>(base).then(setView)
      .catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible'));
  }, [base]);

  async function send(path: string, success: string, body?: unknown) {
    setBusy(true); setMessage('');
    try {
      setView(await clientApi<BankLinesView>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }));
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Opération impossible');
      return false;
    } finally { setBusy(false); }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    const created = await send(base, 'Ligne bancaire enregistrée en brouillon.', {
      ...form, montant: Number(form.montant), effectiveTo: form.effectiveTo || null,
    });
    if (created) setForm(EMPTY);
  }

  const field = (key: keyof typeof EMPTY) => ({
    id: `line-${key}`, value: form[key],
    onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  return <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="bank-lines-title">
    <h3 id="bank-lines-title">Lignes bancaires</h3>
    <p>Une ligne validée par un second acteur Direction ne se modifie plus : un avenant est une nouvelle ligne.</p>
    {message ? <div className={portal.notice} role="status">{message}</div> : null}
    {view?.items.length === 0 ? <p>Aucune ligne bancaire pour ce programme.</p> : null}
    {view?.items.map((line) => <div className={portal.notice} key={line.id} data-testid="bank-line">
      <strong>{line.referenceConvention} · {humanizeCode(line.statut)}</strong>
      <p>{line.banque} · {Number(line.montant).toLocaleString('fr-FR')} GNF · du {day(line.effectiveFrom)}{line.effectiveTo ? ` au ${day(line.effectiveTo)}` : ', sans date de fin'}</p>
      <p>Source : {line.sourceReference} · Préparée par {line.preparedByEmail}{line.approvedByEmail ? ` · Validée par ${line.approvedByEmail}` : ''}</p>
      {line.statut !== 'ARCHIVEE' ? <div className={portal.buttonRow}>
        {line.statut === 'BROUILLON' ? <Button loading={busy} ariaLabel={`Valider la ligne ${line.referenceConvention}`} onClick={() => void send(`${base}/${line.id}/approve`, 'Ligne bancaire validée.')}>Valider</Button> : null}
        <Button variant="outline" loading={busy} ariaLabel={`Archiver la ligne ${line.referenceConvention}`} onClick={() => void send(`${base}/${line.id}/archive`, 'Ligne bancaire archivée.')}>Archiver</Button>
      </div> : null}
    </div>)}
    {view?.banques.length === 0 ? <p>Aucune banque partenaire active. Un administrateur doit d’abord en créer une.</p> : null}
    {view?.banques.length ? <form onSubmit={create}><div className={portal.formGrid}>
      <div className={portal.field}><label htmlFor="line-partenaireBancaireId">Banque partenaire</label><select required {...field('partenaireBancaireId')}><option value="">Choisir une banque</option>{view.banques.map((bank) => <option key={bank.id} value={bank.id}>{bank.nom}</option>)}</select></div>
      <div className={portal.field}><label htmlFor="line-referenceConvention">Référence de la convention</label><input required minLength={2} maxLength={100} {...field('referenceConvention')} /></div>
      <div className={portal.field}><label htmlFor="line-sourceReference">Source du montant</label><input required minLength={2} maxLength={500} {...field('sourceReference')} /></div>
      <div className={portal.field}><label htmlFor="line-montant">Montant de la ligne (GNF)</label><input required type="number" min="1" step="0.01" {...field('montant')} /></div>
      <div className={portal.field}><label htmlFor="line-effectiveFrom">Début d’effet</label><input required type="date" {...field('effectiveFrom')} /></div>
      <div className={portal.field}><label htmlFor="line-effectiveTo">Fin d’effet (facultative)</label><input type="date" {...field('effectiveTo')} /></div>
    </div><div className={portal.buttonRow}><Button type="submit" loading={busy}>Ajouter la ligne</Button></div></form> : null}
  </section>;
}
