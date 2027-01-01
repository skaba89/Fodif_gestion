'use client';

import { FormEvent, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import portal from '../../entrepreneur/portal.module.css';

type Choice = { id: string; nom: string };
type Overview = {
  calculeAt: string;
  indicateurs: { code: string; libelle: string; definition: string; date: string | null; source: string; nombre: number; montant: string }[];
  taux: { code: string; libelle: string; numerateur: string; denominateur: string; unite: string; valeurPct: string | null }[];
  ventilation: { indicateur: string; id: string | null; nom: string | null; nombre: number; montant: string }[];
  controles: { indicateur: string; indicateurMontant: string; sourceMontant: string; concordant: boolean }[];
  filtres: { regions: Choice[]; secteurs: Choice[]; programmes: Choice[]; banques: Choice[] };
};
type Detail = { indicateur: string; page: number; pages: number; total: number; lignes: { reference: string; date: string | null; montant: string; raisonSociale: string; region: string | null; programme: string | null; banque: string | null }[] };

const BASE = '/api/direction/indicateurs';
const AXES: Record<string, string> = { REGION: 'Région', SECTEUR: 'Secteur', PROGRAMME: 'Programme', BANQUE: 'Banque', PRODUIT: 'Produit' };
const EMPTY = { from: '', to: '', regionId: '', secteurId: '', programmeId: '', banqueId: '', axe: 'REGION' };
// Exact decimal strings: grouping only, no float.
const amount = (value: string) => value.replace(/\.00$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))(?<!,\d*)/g, ' ');
const day = (value: string) => value.split('-').reverse().join('/');
const search = (filters: typeof EMPTY, more: Record<string, string> = {}) => new URLSearchParams(Object.entries({ ...filters, ...more }).filter(([, value]) => value)).toString();

export default function IndicatorsPage() {
  const [view, setView] = useState<Overview | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [selected, setSelected] = useState('DEMANDE');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const failed = (error: unknown) => setMessage(error instanceof Error ? error.message : 'Chargement impossible');

  useEffect(() => { clientApi<Overview>(`${BASE}?${search(EMPTY)}`).then(setView).catch(failed); }, []);

  async function apply(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      setView(await clientApi<Overview>(`${BASE}?${search(form)}`));
      setApplied(form); setDetail(null);
    } catch (error) { failed(error); } finally { setBusy(false); }
  }
  async function open(code: string, page = 1) {
    setBusy(true); setMessage('');
    try { setDetail(await clientApi<Detail>(`${BASE}/detail?${search(applied, { indicateur: code, page: String(page) })}`)); } catch (error) { failed(error); } finally { setBusy(false); }
  }
  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const label = (code: string) => view?.indicateurs.find((item) => item.code === code)?.libelle ?? code;
  const choice = (key: 'regionId' | 'secteurId' | 'programmeId' | 'banqueId', name: string, items: Choice[]) => <div className={portal.field}>
    <label htmlFor={`indicator-${key}`}>{name}</label><select id={`indicator-${key}`} value={form[key]} onChange={set(key)}><option value="">Toutes les valeurs</option>{items.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></div>;

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Direction', href: '/direction/tableau-de-bord' }, { label: 'Indicateurs' }]} />
    <p className={portal.eyebrow}>Observatoire</p>
    <h1 className={portal.title}>Indicateurs du portefeuille</h1>
    <p className={portal.lead}>Chaque chiffre a une définition, une source et le détail des opérations qui le composent.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {view ? <>
      <form className={`${portal.card} ${portal.formCard} ${portal.section}`} onSubmit={apply} aria-label="Filtres">
        <div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor="indicator-from">Du</label><input id="indicator-from" type="date" value={form.from} onChange={set('from')} /></div>
          <div className={portal.field}><label htmlFor="indicator-to">Au</label><input id="indicator-to" type="date" value={form.to} onChange={set('to')} /></div>
          {choice('regionId', 'Région', view.filtres.regions)}{choice('secteurId', 'Secteur', view.filtres.secteurs)}
          {choice('programmeId', 'Programme', view.filtres.programmes)}{choice('banqueId', 'Banque', view.filtres.banques)}
          <div className={portal.field}><label htmlFor="indicator-axe">Ventiler par</label><select id="indicator-axe" value={form.axe} onChange={set('axe')}>{Object.entries(AXES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
        </div>
        <div className={portal.buttonRow}><Button type="submit" loading={busy}>Appliquer</Button><Button variant="outline" onClick={() => window.print()}>Imprimer</Button></div>
        {form.banqueId ? <p>Les demandes et les décisions ne sont pas rattachées à une banque : elles sont à zéro avec ce filtre.</p> : null}
      </form>

      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Indicateurs">
        <table className={portal.table}><caption>Calculé le {new Date(view.calculeAt).toLocaleString('fr-FR')}, montants en GNF</caption>
          <thead><tr><th>Indicateur</th><th>Montant</th><th>Nombre</th><th>Définition</th><th>Période appliquée à</th><th>Détail</th></tr></thead>
          <tbody>{view.indicateurs.map((item) => <tr key={item.code} data-testid={`indicator-${item.code}`}><td>{item.libelle}</td><td>{amount(item.montant)}</td><td>{item.nombre}</td><td>{item.definition}</td><td>{item.date ?? 'sans objet'}</td>
            <td><Button variant="outline" loading={busy} ariaLabel={`Détail : ${item.libelle}`} onClick={() => void open(item.code)}>Détail</Button></td></tr>)}</tbody></table>
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="indicator-rates">
        <h2 id="indicator-rates">Taux</h2>
        {view.taux.map((item) => <p key={item.code} data-testid={`rate-${item.code}`}><strong>{item.libelle} : {item.valeurPct === null ? 'non calculable' : `${item.valeurPct.replace('.', ',')} %`}</strong> ({amount(item.numerateur)} sur {amount(item.denominateur)} {item.unite})</p>)}
      </section>

      {detail ? <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Détail de l’indicateur">
        <table className={portal.table}><caption>{label(detail.indicateur)} : {detail.total} ligne(s), page {detail.page} sur {detail.pages}</caption>
          <thead><tr><th>Référence</th><th>Date</th><th>Montant</th><th>Entreprise</th><th>Région</th><th>Programme</th><th>Banque</th></tr></thead>
          <tbody>{detail.lignes.map((row, index) => <tr key={`${row.reference}-${index}`}><td>{row.reference}</td><td>{row.date ? day(row.date) : '—'}</td><td>{amount(row.montant)}</td><td>{row.raisonSociale}</td><td>{row.region ?? 'Non renseigné'}</td><td>{row.programme ?? 'Non renseigné'}</td><td>{row.banque ?? '—'}</td></tr>)}</tbody></table>
        <div className={portal.buttonRow}>
          <Button variant="outline" disabled={detail.page <= 1} loading={busy} onClick={() => void open(detail.indicateur, detail.page - 1)}>Page précédente</Button>
          <Button variant="outline" disabled={detail.page >= detail.pages} loading={busy} onClick={() => void open(detail.indicateur, detail.page + 1)}>Page suivante</Button>
          <a className={portal.secondary} href={`${BASE}/export?${search(applied, { indicateur: detail.indicateur })}`} download>Exporter en CSV</a>
        </div>
      </section> : null}

      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Ventilation">
        <div className={portal.field}><label htmlFor="indicator-selected">Indicateur ventilé</label><select id="indicator-selected" value={selected} onChange={(event) => setSelected(event.target.value)}>{view.indicateurs.map((item) => <option key={item.code} value={item.code}>{item.libelle}</option>)}</select></div>
        <table className={portal.table}><caption>{label(selected)} par {AXES[applied.axe].toLowerCase()}</caption><thead><tr><th>{AXES[applied.axe]}</th><th>Montant</th><th>Nombre</th></tr></thead>
          <tbody>{view.ventilation.filter((row) => row.indicateur === selected).map((row) => <tr key={row.id ?? 'inconnu'}><td>{row.nom ?? 'Non renseigné'}</td><td>{amount(row.montant)}</td><td>{row.nombre}</td></tr>)}</tbody></table>
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="indicator-controls">
        <h2 id="indicator-controls">Contrôle avec les opérations</h2>
        <p>Totaux du portefeuille entier, sans filtre, recalculés depuis les tables d’origine.</p>
        {view.controles.map((item) => <p key={item.indicateur} data-testid="indicator-control">{label(item.indicateur)} : {item.concordant ? 'concordant' : `ÉCART, ${amount(item.indicateurMontant)} contre ${amount(item.sourceMontant)} à la source`}</p>)}
      </section>
    </> : null}
  </main>;
}
