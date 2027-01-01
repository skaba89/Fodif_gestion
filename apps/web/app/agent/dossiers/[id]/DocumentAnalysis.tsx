'use client';

import { useEffect, useState } from 'react';
import { clientApi } from '../../../../lib/client-api';
import Button from '../../../_shared/Button';
import portal from '../../../entrepreneur/portal.module.css';

type Review = { decision: 'CONFIRME' | 'CORRIGE' | 'REJETE'; valeur: string | null; motif: string | null; par: string; at: string };
type Field = { id: string; code: string; valeur: string | null; page: number | null; confiance: string; formatValide: boolean; coherence: string; lecture: 'TEXTE' | 'OCR'; revues: Review[] };
type Analysis = { id: string; statut: 'EN_ATTENTE' | 'EN_COURS' | 'TERMINEE' | 'MANUELLE'; motif: string | null; antivirus: string | null; champs: Field[] };
type Result = { analyse: Analysis | null };

const FIELDS: Record<string, string> = { RCCM: 'RCCM', NIF: 'NIF', DATE_IMMATRICULATION: 'Date d’immatriculation', CHIFFRE_AFFAIRES: 'Chiffre d’affaires (GNF)', TOTAL_BILAN: 'Total du bilan (GNF)', RESULTAT_NET: 'Résultat net (GNF)' };
const CONFIDENCE: Record<string, string> = { ELEVEE: 'Confiance élevée', MOYENNE: 'Plusieurs valeurs trouvées', FAIBLE: 'Format inattendu', ABSENTE: 'Non trouvé' };
const SCAN_CONFIDENCE: Record<string, string> = { MOYENNE: 'Lu sur un scan', FAIBLE: 'Lu sur un scan, lecture incertaine ou plusieurs valeurs' };
const COHERENCE: Record<string, string> = { CONCORDE: 'identique à la fiche PME', DIFFERENT: 'différent de la fiche PME' };
const DECISIONS = { CONFIRME: 'Confirmé', CORRIGE: 'Corrigé', REJETE: 'Rejeté' };
const REASONS: Record<string, string> = {
  SCAN_SANS_TEXTE: 'ce scan ne contient pas de texte lisible', IMAGE_SANS_OCR: 'cette image n’a pas été lue, relancez la lecture',
  SCAN_ILLISIBLE: 'le scan ou la photo n’est pas assez net, ou n’est pas droit', IMAGE_TROP_GRANDE: 'l’image dépasse 25 millions de pixels',
  TROP_DE_SCANS: 'le document contient plus de 10 pages scannées', TROP_LOURD: 'le document demande trop de mémoire',
  ILLISIBLE: 'le fichier est illisible', TROP_DE_PAGES: 'le document dépasse 50 pages', TROP_LONG: 'la lecture a pris trop de temps',
  FICHIER_INFECTE: 'l’antivirus a détecté une menace, n’ouvrez pas ce fichier', ANTIVIRUS_INDISPONIBLE: 'l’antivirus est indisponible',
  INTEGRITE: 'le fichier a changé depuis son dépôt', STOCKAGE_INDISPONIBLE: 'le fichier est momentanément inaccessible',
};
const running = (analysis: Analysis | null) => analysis?.statut === 'EN_ATTENTE' || analysis?.statut === 'EN_COURS';

/** Reading aid: every value waits for the agent, and nothing here changes the document status. */
export default function DocumentAnalysis({ documentId, name }: { documentId: string; name: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/agent/documents/${documentId}/analysis`;
  const pending = running(result?.analyse ?? null);

  async function send(path: string, init?: RequestInit) {
    setBusy(true); setMessage('');
    try {
      setResult(await clientApi<Result>(`${base}${path}`, init));
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Opération impossible');
      return false;
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!pending) return undefined;
    const timer = setTimeout(() => {
      clientApi<Result>(base).then(setResult).catch((error) => setMessage(error instanceof Error ? error.message : 'Lecture interrompue'));
    }, 1500);
    return () => clearTimeout(timer);
  }, [base, pending, result]);

  const analysis = result?.analyse ?? null;
  return <div style={{ gridColumn: '1 / -1', minWidth: 0 }} data-testid="document-analysis">
    <div className={portal.buttonRow}>
      {result === null ? <Button variant="outline" loading={busy} ariaLabel={`Afficher la lecture de ${name}`} onClick={() => void send('')}>Lecture assistée</Button>
        : <Button variant="outline" loading={busy || pending} ariaLabel={`Lancer la lecture de ${name}`} onClick={() => void send('', { method: 'POST' })}>{analysis ? 'Relancer la lecture' : 'Lancer la lecture'}</Button>}
    </div>
    <div role="status">
      {message ? <p>{message}</p> : null}
      {result && !analysis ? <p>Ce document n’a pas encore été lu.</p> : null}
      {pending ? <p>Lecture en cours…</p> : null}
      {analysis?.statut === 'MANUELLE' ? <p>Lecture manuelle nécessaire : {REASONS[analysis.motif ?? ''] ?? 'lecture impossible'}.</p> : null}
      {analysis?.statut === 'TERMINEE' ? <p>Valeurs lues par des règles fixes, à vérifier sur le document. Elles ne prouvent pas son authenticité.{analysis.antivirus === 'NON_CONTROLE' ? ' Antivirus non activé : fichier non contrôlé.' : ''}</p> : null}
    </div>
    {analysis?.champs.map((field) => <FieldReview key={field.id} field={field} busy={busy} onReview={(body) => send(`/fields/${field.id}`, { method: 'POST', body: JSON.stringify(body) })} />)}
  </div>;
}

function FieldReview({ field, busy, onReview }: { field: Field; busy: boolean; onReview: (body: unknown) => Promise<boolean> }) {
  const [valeur, setValeur] = useState('');
  const [motif, setMotif] = useState('');
  const label = FIELDS[field.code] ?? field.code;
  const last = field.revues[0];
  const scan = field.lecture === 'OCR' && field.formatValide;
  async function review(decision: string) {
    if (await onReview({ decision, valeur: decision === 'CORRIGE' || (scan && decision === 'CONFIRME') ? valeur : undefined, motif: motif || undefined })) { setValeur(''); setMotif(''); }
  }
  return <div className={portal.notice} data-testid="document-field">
    <p><strong>{label} : {field.valeur ?? '—'}</strong></p>
    <p>{scan ? SCAN_CONFIDENCE[field.confiance] : CONFIDENCE[field.confiance]}{field.page ? ` · page ${field.page}` : ''}{COHERENCE[field.coherence] ? ` · ${COHERENCE[field.coherence]}` : ''}</p>
    <p>{last ? `${DECISIONS[last.decision]}${last.valeur ? ` : ${last.valeur}` : ''} · ${last.par} · ${new Date(last.at).toLocaleString('fr-FR')}${last.motif ? ` · ${last.motif}` : ''}` : 'À vérifier par un agent'}</p>
    {field.formatValide && !scan ? <div className={portal.buttonRow}><Button loading={busy} ariaLabel={`Confirmer ${label}`} onClick={() => void review('CONFIRME')}>Confirmer</Button></div> : null}
    <details open={scan && !last}><summary>{scan ? 'Vérifier' : 'Corriger ou rejeter'} {label}</summary>
      {scan ? <p>Un scan peut être mal lu. Saisissez ce qui est écrit sur le document, puis confirmez, ou corrigez si c’est différent.</p> : null}
      <div className={portal.formGrid}>
        <div className={portal.field}><label htmlFor={`value-${field.id}`}>Valeur lue sur le document</label><input id={`value-${field.id}`} maxLength={100} value={valeur} onChange={(event) => setValeur(event.target.value)} /></div>
        <div className={portal.field}><label htmlFor={`reason-${field.id}`}>Motif</label><input id={`reason-${field.id}`} maxLength={500} value={motif} onChange={(event) => setMotif(event.target.value)} /></div>
      </div>
      <div className={portal.buttonRow}>
        {scan ? <Button loading={busy} ariaLabel={`Confirmer ${label}`} onClick={() => void review('CONFIRME')}>Confirmer</Button> : null}
        <Button loading={busy} onClick={() => void review('CORRIGE')}>Corriger</Button>
        <Button variant="outline" loading={busy} onClick={() => void review('REJETE')}>Rejeter</Button>
      </div>
    </details>
  </div>;
}
