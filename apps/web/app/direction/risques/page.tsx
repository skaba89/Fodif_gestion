'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import Button from '../../_shared/Button';
import portal from '../../entrepreneur/portal.module.css';

type Share = { id: string | null; nom: string; exposition: string; partPct: string; nombre: number };
type Overview = {
  expositionTotale: string; expositionPrets: string; expositionGaranties: string;
  concentrations: Record<'EMPRUNTEUR' | 'BANQUE' | 'SECTEUR' | 'REGION', Share[]>;
  retards: { tranche: string; nombre: number; exposition: string; montantEnRetard: string; partPct: string }[];
  alertes: { indicateur: string; nom: string; partPct: string; seuilPct: string }[];
  donneesManquantes: { banque: number; secteur: number; region: number }; paiementsNonAffectes: number;
  scenario: { nombreEmprunteurs: number; pertePct: string; expositionTouchee: string; perte: string; partPct: string };
  seuils: { id: string; indicateur: string; seuilPct: string; sourceReference: string; statut: string; proposePar: string }[];
  instantanes: { id: string; expositionTotale: string; creeAt: string; creePar: string }[];
};

const BASE = '/api/direction/risques';
const INDICATORS: Record<string, string> = { EMPRUNTEUR: 'Emprunteur', BANQUE: 'Banque', SECTEUR: 'Secteur', REGION: 'Région', RETARD_90: 'Retard de plus de 90 jours' };
const AGES: Record<string, string> = { A_JOUR: 'À jour', '1_30': '1 à 30 jours', '31_90': '31 à 90 jours', PLUS_90: 'Plus de 90 jours' };
const amount = (value: string) => `${Number(value).toLocaleString('fr-FR')} GNF`;
const percent = (value: string) => `${Number(value).toLocaleString('fr-FR')} %`;

export default function RiskPage() {
  const [view, setView] = useState<Overview | null>(null);
  const [scenario, setScenario] = useState({ emprunteurs: '1', perte: '50' });
  const [threshold, setThreshold] = useState({ indicateur: 'EMPRUNTEUR', seuilPct: '', sourceReference: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (emprunteurs: string, perte: string) => {
    setView(await clientApi<Overview>(`${BASE}?${new URLSearchParams({ emprunteurs, perte })}`));
  }, []);
  useEffect(() => {
    load('1', '50').catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible'));
  }, [load]);

  async function run(success: string, action?: () => Promise<unknown>) {
    setBusy(true); setMessage('');
    try {
      await action?.();
      await load(scenario.emprunteurs, scenario.perte);
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Opération impossible');
      return false;
    } finally { setBusy(false); }
  }
  const post = (path: string, body?: unknown) => () => clientApi(`${BASE}/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });

  async function propose(event: FormEvent) {
    event.preventDefault();
    if (await run('Seuil proposé. Un second acteur Direction doit le valider.', post('thresholds', { ...threshold, seuilPct: Number(threshold.seuilPct) }))) {
      setThreshold((current) => ({ ...current, seuilPct: '', sourceReference: '' }));
    }
  }

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Direction', href: '/direction/tableau-de-bord' }, { label: 'Risques' }]} />
    <p className={portal.eyebrow}>Portefeuille</p>
    <h1 className={portal.title}>Exposition et risques</h1>
    <p className={portal.lead}>Ces mesures éclairent une décision humaine. Elles n’acceptent et ne refusent aucun dossier.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {view ? <>
      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="risk-total">
        <h2 id="risk-total">Exposition brute : {amount(view.expositionTotale)}</h2>
        <p>Prêts : {amount(view.expositionPrets)} · Garanties : {amount(view.expositionGaranties)}</p>
        <p>Données manquantes : {view.donneesManquantes.banque} sans banque, {view.donneesManquantes.secteur} sans secteur, {view.donneesManquantes.region} sans région, {view.paiementsNonAffectes} paiement(s) sans échéance, non déduits.</p>
        {view.alertes.map((alert) => <p key={`${alert.indicateur}-${alert.nom}`} data-testid="risk-alert"><strong>Alerte {INDICATORS[alert.indicateur]} :</strong> {alert.nom}, {percent(alert.partPct)} pour un seuil de {percent(alert.seuilPct)}</p>)}
        {view.alertes.length === 0 ? <p>{view.seuils.some((item) => item.statut === 'ACTIF') ? 'Aucun seuil dépassé.' : 'Aucun seuil validé : aucune alerte ne peut être calculée.'}</p> : null}
      </section>

      {(['EMPRUNTEUR', 'BANQUE', 'SECTEUR', 'REGION'] as const).map((key) => <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} key={key} tabIndex={0} role="region" aria-label={`Concentration par ${INDICATORS[key].toLowerCase()}`}>
        <table className={portal.table}><caption>Concentration par {INDICATORS[key].toLowerCase()}{view.concentrations[key].length > 10 ? ' (10 premiers)' : ''}</caption>
          <thead><tr><th>{INDICATORS[key]}</th><th>Exposition</th><th>Part</th><th>Engagements</th></tr></thead>
          <tbody>{view.concentrations[key].slice(0, 10).map((share) => <tr key={share.id ?? 'inconnu'}><td>{share.nom}</td><td>{amount(share.exposition)}</td><td>{percent(share.partPct)}</td><td>{share.nombre}</td></tr>)}</tbody></table>
      </section>)}

      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Ancienneté des retards">
        <table className={portal.table}><caption>Prêts par ancienneté du plus vieux retard</caption>
          <thead><tr><th>Retard</th><th>Prêts</th><th>Encours concerné</th><th>Montant en retard</th><th>Part des prêts</th></tr></thead>
          <tbody>{view.retards.map((age) => <tr key={age.tranche}><td>{AGES[age.tranche]}</td><td>{age.nombre}</td><td>{amount(age.exposition)}</td><td>{amount(age.montantEnRetard)}</td><td>{percent(age.partPct)}</td></tr>)}</tbody></table>
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="risk-stress">
        <h2 id="risk-stress">Scénario fictif</h2>
        <form onSubmit={(event) => { event.preventDefault(); void run('Scénario calculé.'); }}><div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor="stress-count">Plus gros emprunteurs en défaut</label><input id="stress-count" required type="number" min="1" max="50" value={scenario.emprunteurs} onChange={(event) => setScenario((current) => ({ ...current, emprunteurs: event.target.value }))} /></div>
          <div className={portal.field}><label htmlFor="stress-loss">Perte supposée (%)</label><input id="stress-loss" required type="number" min="0" max="100" step="0.01" value={scenario.perte} onChange={(event) => setScenario((current) => ({ ...current, perte: event.target.value }))} /></div>
        </div><div className={portal.buttonRow}><Button type="submit" variant="outline" loading={busy}>Calculer</Button></div></form>
        <p data-testid="risk-scenario">{view.scenario.nombreEmprunteurs} emprunteur(s), {amount(view.scenario.expositionTouchee)} exposés, perte de {amount(view.scenario.perte)}, soit {percent(view.scenario.partPct)} du portefeuille.</p>
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="risk-thresholds">
        <h2 id="risk-thresholds">Seuils d’alerte</h2>
        {view.seuils.map((item) => <div className={portal.notice} key={item.id} data-testid="risk-threshold">
          <p><strong>{INDICATORS[item.indicateur]} : {percent(item.seuilPct)} · {item.statut === 'ACTIF' ? 'Actif' : 'À valider'}</strong></p><p>Source : {item.sourceReference} · Proposé par {item.proposePar}</p>
          {item.statut === 'PROPOSE' ? <div className={portal.buttonRow}>
            <Button loading={busy} ariaLabel={`Valider le seuil ${item.sourceReference}`} onClick={() => void run('Seuil validé.', post(`thresholds/${item.id}/approve`))}>Valider</Button>
            <Button variant="outline" loading={busy} ariaLabel={`Refuser le seuil ${item.sourceReference}`} onClick={() => void run('Seuil refusé.', post(`thresholds/${item.id}/refuse`))}>Refuser</Button>
          </div> : null}
        </div>)}
        <form onSubmit={propose}><div className={portal.formGrid}>
          <div className={portal.field}><label htmlFor="threshold-indicator">Indicateur</label><select id="threshold-indicator" value={threshold.indicateur} onChange={(event) => setThreshold((current) => ({ ...current, indicateur: event.target.value }))}>{Object.entries(INDICATORS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div className={portal.field}><label htmlFor="threshold-value">Seuil (%)</label><input id="threshold-value" required type="number" min="0.01" max="100" step="0.01" value={threshold.seuilPct} onChange={(event) => setThreshold((current) => ({ ...current, seuilPct: event.target.value }))} /></div>
          <div className={portal.field}><label htmlFor="threshold-source">Décision source</label><input id="threshold-source" required minLength={2} maxLength={500} value={threshold.sourceReference} onChange={(event) => setThreshold((current) => ({ ...current, sourceReference: event.target.value }))} /></div>
        </div><div className={portal.buttonRow}><Button type="submit" loading={busy}>Proposer le seuil</Button></div></form>
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="risk-snapshots">
        <h2 id="risk-snapshots">Instantanés</h2>
        <p>Un instantané fige ces mesures à une date. Il ne se modifie plus.</p>
        {view.instantanes.map((item) => <p key={item.id} data-testid="risk-snapshot">{new Date(item.creeAt).toLocaleString('fr-FR')} · {amount(item.expositionTotale)} · {item.creePar}</p>)}
        <div className={portal.buttonRow}><Button variant="outline" loading={busy} onClick={() => void run('Instantané enregistré.', post('snapshots'))}>Figer un instantané</Button></div>
      </section>
    </> : null}
  </main>;
}
