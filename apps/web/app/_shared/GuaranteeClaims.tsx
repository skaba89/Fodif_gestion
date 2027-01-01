'use client';

import { FormEvent, useState } from 'react';
import Button from './Button';
import { humanizeCode } from './displayLabels';
import type { GuaranteeMode } from './GuaranteeRegister';
import portal from '../entrepreneur/portal.module.css';

type Operation = { id: string; type: string; montant: string; reference: string; dateOperation: string; statut: string };
export type Claim = {
  id: string; referenceBanque: string; dateDefaut: string; statut: string; montantReclame: string; montantAccepte?: string | null;
  motif: string; motifDecision?: string | null; operations: Operation[];
};
type Send = (path: string, success: string, body?: unknown) => Promise<boolean>;
type Shared = { base: string; busy: boolean; send: Send };

const amount = (value: string) => `${Number(value).toLocaleString('fr-FR')} GNF`;
const day = (value: string) => value.split('-').reverse().join('/');

function DeclareForm({ base, busy, send, guaranteeId }: Shared & { guaranteeId: string }) {
  const [form, setForm] = useState({ referenceBanque: '', dateDefaut: '', montantReclame: '', motif: '' });
  const field = (key: keyof typeof form) => ({
    id: `claim-${key}-${guaranteeId}`, value: form[key], required: true,
    onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await send(`${base}/${guaranteeId}/claims`, 'Appel déclaré. La Direction doit le décider.', { ...form, montantReclame: Number(form.montantReclame) })) {
      setForm({ referenceBanque: '', dateDefaut: '', montantReclame: '', motif: '' });
    }
  }
  return <details><summary>Déclarer un appel en garantie</summary><form onSubmit={submit}><div className={portal.formGrid}>
    <div className={portal.field}><label htmlFor={`claim-referenceBanque-${guaranteeId}`}>Référence de la banque</label><input minLength={2} maxLength={100} {...field('referenceBanque')} /></div>
    <div className={portal.field}><label htmlFor={`claim-dateDefaut-${guaranteeId}`}>Date du défaut</label><input type="date" {...field('dateDefaut')} /></div>
    <div className={portal.field}><label htmlFor={`claim-montantReclame-${guaranteeId}`}>Montant réclamé (GNF)</label><input type="number" min="0.01" step="0.01" {...field('montantReclame')} /></div>
    <div className={portal.field}><label htmlFor={`claim-motif-${guaranteeId}`}>Motif de l’appel</label><input minLength={5} maxLength={500} {...field('motif')} /></div>
  </div><div className={portal.buttonRow}><Button type="submit" loading={busy}>Déclarer l’appel</Button></div></form></details>;
}

function DecisionForm({ base, busy, send, claim }: Shared & { claim: Claim }) {
  const [accepted, setAccepted] = useState('');
  const [motif, setMotif] = useState('');
  return <form onSubmit={(event) => {
    event.preventDefault();
    void send(`${base}/claims/${claim.id}/accept`, 'Appel accepté.', { montantAccepte: Number(accepted), motif });
  }}><div className={portal.formGrid}>
    <div className={portal.field}><label htmlFor={`accepted-${claim.id}`}>Montant accepté (GNF)</label><input id={`accepted-${claim.id}`} required type="number" min="0.01" step="0.01" value={accepted} onChange={(event) => setAccepted(event.target.value)} /></div>
    <div className={portal.field}><label htmlFor={`decision-${claim.id}`}>Motif de la décision</label><input id={`decision-${claim.id}`} required minLength={5} maxLength={500} value={motif} onChange={(event) => setMotif(event.target.value)} /></div>
  </div><div className={portal.buttonRow}>
    <Button type="submit" loading={busy}>Accepter l’appel</Button>
    <Button variant="outline" loading={busy} onClick={() => void send(`${base}/claims/${claim.id}/reject`, 'Appel rejeté.', { motif })}>Rejeter l’appel</Button>
  </div></form>;
}

function OperationForm({ base, busy, send, claim }: Shared & { claim: Claim }) {
  const empty = { type: 'INDEMNISATION', montant: '', dateOperation: '', reference: '' };
  const [form, setForm] = useState(empty);
  const field = (key: keyof typeof form) => ({
    id: `operation-${key}-${claim.id}`, value: form[key], required: true,
    onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await send(`${base}/claims/${claim.id}/operations`, 'Opération enregistrée. Un second acteur Direction doit la valider.', { ...form, montant: Number(form.montant) })) setForm(empty);
  }
  return <details><summary>Enregistrer une indemnité ou un recouvrement</summary><p>L’opération est déjà faite hors de l’application : aucun paiement n’est envoyé.</p><form onSubmit={submit}><div className={portal.formGrid}>
    <div className={portal.field}><label htmlFor={`operation-type-${claim.id}`}>Type d’opération</label><select {...field('type')}><option value="INDEMNISATION">Indemnisation</option><option value="RECOUVREMENT">Recouvrement</option></select></div>
    <div className={portal.field}><label htmlFor={`operation-montant-${claim.id}`}>Montant de l’opération (GNF)</label><input type="number" min="0.01" step="0.01" {...field('montant')} /></div>
    <div className={portal.field}><label htmlFor={`operation-dateOperation-${claim.id}`}>Date de l’opération</label><input type="date" {...field('dateOperation')} /></div>
    <div className={portal.field}><label htmlFor={`operation-reference-${claim.id}`}>Référence de l’opération</label><input minLength={2} maxLength={100} {...field('reference')} /></div>
  </div><div className={portal.buttonRow}><Button type="submit" loading={busy}>Enregistrer l’opération</Button></div></form></details>;
}

export default function GuaranteeClaims({ guaranteeId, engaged, claims, mode, ...shared }: Shared & {
  guaranteeId: string; engaged: boolean; claims: Claim[]; mode: GuaranteeMode;
}) {
  const { base, busy, send } = shared;
  return <>
    {claims.map((claim) => <div className={portal.notice} key={claim.id} data-testid="guarantee-claim">
      <strong>Appel {claim.referenceBanque} · {humanizeCode(claim.statut)}</strong>
      <p>{amount(claim.montantReclame)} réclamés{claim.montantAccepte != null ? ` · ${amount(claim.montantAccepte)} acceptés` : ''} · défaut du {day(claim.dateDefaut)} · {claim.motif}</p>
      {claim.motifDecision ? <p>Décision : {claim.motifDecision}</p> : null}
      {claim.operations.map((operation) => <div key={operation.id}>
        <p>{humanizeCode(operation.type)} de {amount(operation.montant)} le {day(operation.dateOperation)} · {operation.reference} · {humanizeCode(operation.statut)}</p>
        {mode === 'direction' && operation.statut === 'A_VALIDER' ? <div className={portal.buttonRow}>
          <Button loading={busy} ariaLabel={`Valider l’opération ${operation.reference}`} onClick={() => void send(`${base}/operations/${operation.id}/validate`, 'Opération validée.')}>Valider</Button>
          <Button variant="outline" loading={busy} ariaLabel={`Rejeter l’opération ${operation.reference}`} onClick={() => void send(`${base}/operations/${operation.id}/reject`, 'Opération rejetée.')}>Rejeter</Button>
        </div> : null}
      </div>)}
      {mode === 'direction' && claim.statut === 'DECLARE' ? <DecisionForm {...shared} claim={claim} /> : null}
      {mode === 'direction' && claim.statut === 'ACCEPTE' ? <OperationForm {...shared} claim={claim} /> : null}
    </div>)}
    {engaged && mode !== 'read' ? <DeclareForm {...shared} guaranteeId={guaranteeId} /> : null}
  </>;
}
