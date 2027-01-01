'use client';

import { useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import { LINK_LABELS, TYPE_LABELS } from '../../../lib/directory-labels';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import portal from '../../entrepreneur/portal.module.css';

type Row = { type: string; maillon: string; region: string; nombre: string };
const BASE = '/api/direction/annuaire';

export default function DirectorySummaryPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => { clientApi<Row[]>(BASE).then(setRows).catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }, []);
  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Direction', href: '/direction/tableau-de-bord' }, { label: 'Annuaire' }]} />
    <p className={portal.eyebrow}>Mise en relation</p>
    <h1 className={portal.title}>Synthèse de l’annuaire</h1>
    <p className={portal.lead}>Entreprises publiées, par activité et par région. Aucune entreprise n’est nommée et les groupes de moins de trois ne sont pas chiffrés.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {rows ? <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Synthèse de l’annuaire">
      <table className={portal.table}><caption>Publications en cours</caption><thead><tr><th>Type</th><th>Activité</th><th>Région</th><th>Entreprises</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={`${row.type}-${row.maillon}-${row.region}`}><td>{TYPE_LABELS[row.type]}</td><td>{LINK_LABELS[row.maillon]}</td><td>{row.region}</td><td>{row.nombre}</td></tr>)}</tbody></table>
      <a className={portal.secondary} href={`${BASE}/export`} download>Exporter en CSV</a>
    </section> : null}
  </main>;
}
