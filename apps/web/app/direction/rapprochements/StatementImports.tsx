'use client';

import { FormEvent, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Button from '../../_shared/Button';
import { humanizeCode } from '../../_shared/displayLabels';
import portal from '../../entrepreneur/portal.module.css';

type StatementImport = {
  id: string; banqueNom: string; nomFichier: string; empreinte: string; statut: string; nbLignes: number;
  nbIntegrees?: number | null; totalDebit: string; totalCredit: string; importePar: string; controlePar?: string | null; motifRejet?: string | null;
};
type StatementDetail = StatementImport & {
  lignes: { reference: string; dateOperation: string; sens: string; montant: string; libelle?: string | null; controle: string }[];
};

const BASE = '/api/direction/rapprochements/imports';
const TEMPLATE = 'reference;date_operation;date_valeur;sens;montant;libelle';
const CONTROL: Record<string, string> = { NOUVEAU: 'Nouveau', DEJA_PRESENT: 'Déjà présent', DIFFERENT: 'Différent de l’existant' };
const amount = (value: string) => Number(value).toLocaleString('fr-FR');
const day = (value: string) => value.split('-').reverse().join('/');

export default function StatementImports({ banks, onIntegrated }: { banks: { id: string; nom: string }[]; onIntegrated: () => void }) {
  const [items, setItems] = useState<StatementImport[]>([]);
  const [detail, setDetail] = useState<StatementDetail | null>(null);
  const [bankId, setBankId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileInput, setFileInput] = useState(0);
  const [reason, setReason] = useState('');
  const [messages, setMessages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    clientApi<{ items: StatementImport[] }>(BASE).then((result) => setItems(result.items))
      .catch((error) => setMessages([error instanceof Error ? error.message : 'Chargement impossible']));
  }, []);

  async function run(success: string | null, action: () => Promise<StatementDetail>) {
    setBusy(true); setMessages([]);
    try {
      setDetail(await action());
      setItems((await clientApi<{ items: StatementImport[] }>(BASE)).items);
      if (success) setMessages([success]);
      return true;
    } catch (error) {
      // The API returns one message per refused line.
      const message: unknown = error instanceof Error ? error.message : 'Opération impossible';
      setMessages(String(message).split(/,(?=Ligne \d|…)/));
      return false;
    } finally { setBusy(false); }
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const done = await run('Relevé importé. Un second acteur Direction doit le contrôler.', async () => clientApi<StatementDetail>(BASE, {
      method: 'POST', body: JSON.stringify({ banqueId: bankId, nomFichier: file.name, contenu: await file.text() }),
    }));
    if (done) { setFile(null); setFileInput((current) => current + 1); }
  }

  async function integrate(id: string) {
    if (await run('Mouvements intégrés, prêts à être rapprochés.', () => clientApi<StatementDetail>(`${BASE}/${id}/integrate`, { method: 'POST' }))) onIntegrated();
  }

  async function reject(event: FormEvent, id: string) {
    event.preventDefault();
    if (await run('Import rejeté : aucun mouvement créé.', () => clientApi<StatementDetail>(`${BASE}/${id}/reject`, { method: 'POST', body: JSON.stringify({ motif: reason }) }))) setReason('');
  }

  return <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="statement-imports-title">
    <h2 id="statement-imports-title">Importer un relevé CSV</h2>
    <p>Le fichier est accepté en entier ou refusé. Il crée des mouvements seulement après le contrôle d’un second acteur Direction, et ne rapproche rien automatiquement.</p>
    <p>Première ligne attendue, en UTF-8 : <code style={{ overflowWrap: 'anywhere' }}>{TEMPLATE}</code></p>
    {messages.length ? <div className={portal.notice} role="status">{messages.map((message) => <p key={message}>{message}</p>)}</div> : null}
    <form onSubmit={upload}>
      <div className={portal.formGrid}>
        <div className={portal.field}><label htmlFor="importBank">Banque du relevé</label><select id="importBank" required value={bankId} onChange={(event) => setBankId(event.target.value)}><option value="">Choisir une banque</option>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.nom}</option>)}</select></div>
        <div className={portal.field}><label htmlFor="importFile">Fichier CSV</label><input key={fileInput} id="importFile" type="file" accept=".csv,text/csv" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></div>
      </div>
      <div className={portal.buttonRow}><Button type="submit" loading={busy}>Importer le relevé</Button></div>
    </form>

    {items.map((item) => <div className={portal.notice} key={item.id} data-testid="statement-import">
      <strong style={{ overflowWrap: 'anywhere' }}>{item.nomFichier} · {item.statut === 'EN_CONTROLE' ? 'En contrôle' : item.statut === 'INTEGRE' ? 'Intégré' : humanizeCode(item.statut)}</strong>
      <p>{item.banqueNom} · {item.nbLignes} mouvement(s) · débit {amount(item.totalDebit)} GNF · crédit {amount(item.totalCredit)} GNF</p>
      <p>Importé par {item.importePar}{item.controlePar ? ` · Contrôlé par ${item.controlePar}` : ''}{item.nbIntegrees != null ? ` · ${item.nbIntegrees} nouveau(x)` : ''}{item.motifRejet ? ` · Motif : ${item.motifRejet}` : ''}</p>
      <div className={portal.buttonRow}><Button variant="outline" loading={busy} ariaLabel={`Ouvrir le relevé ${item.nomFichier}`} onClick={() => void run(null, () => clientApi<StatementDetail>(`${BASE}/${item.id}`))}>Ouvrir</Button></div>
    </div>)}

    {detail ? <div data-testid="statement-detail">
      <h3 style={{ overflowWrap: 'anywhere' }}>Contrôle de {detail.nomFichier}</h3>
      <p style={{ overflowWrap: 'anywhere' }}>Empreinte SHA-256 : {detail.empreinte}</p>
      <div className={portal.tableCard} tabIndex={0} role="region" aria-label="Lignes du relevé importé">
        <table className={portal.table}><thead><tr><th>Référence</th><th>Date</th><th>Sens</th><th>Montant</th><th>Contrôle</th></tr></thead>
          <tbody>{detail.lignes.map((line) => <tr key={line.reference}>
            <td><strong>{line.reference}</strong>{line.libelle ? <><br />{line.libelle}</> : null}</td><td>{day(line.dateOperation)}</td>
            <td>{humanizeCode(line.sens)}</td><td>{amount(line.montant)} GNF</td><td>{detail.statut === 'INTEGRE' ? 'Intégré' : CONTROL[line.controle]}</td>
          </tr>)}</tbody></table>
      </div>
      {detail.statut === 'EN_CONTROLE' ? <>
        <div className={portal.buttonRow}><Button loading={busy} onClick={() => void integrate(detail.id)}>Intégrer les mouvements</Button></div>
        <form onSubmit={(event) => void reject(event, detail.id)}>
          <div className={portal.field}><label htmlFor="importReason">Motif du rejet</label><input id="importReason" required minLength={5} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
          <div className={portal.buttonRow}><Button type="submit" variant="outline" loading={busy}>Rejeter l’import</Button></div>
        </form>
      </> : null}
    </div> : null}
  </section>;
}
