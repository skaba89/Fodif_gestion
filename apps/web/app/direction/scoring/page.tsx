'use client';

import { useEffect, useState } from 'react';
import { clientApi } from '../../../lib/client-api';
import Breadcrumbs from '../../_shared/Breadcrumbs';
import portal from '../../entrepreneur/portal.module.css';

type Quality = {
  calculeAt: string; effectifMinimal: number;
  synthese: { nombre: number; moyenne: string | null; faible: number; modere: number; eleve: number; avecDonneeManquante: number; fragiles: number; sansProvenance: number; sansJustification: number };
  groupes: { axe: string; groupe: string; nombre: number; moyenne: string | null; ecart: string | null; favorablePct: string | null }[];
  stabilite: { suivis: number; recalcules: number; ecartMoyen: string | null; ecartMax: string | null; changementsNiveau: number };
  decisions: { recommandation: string; decision: string; nombre: number }[];
};

const AXES: Record<string, string> = { REGION: 'Région', SECTEUR: 'Secteur', TAILLE: 'Taille de l’entreprise', GENRE_DIRIGEANT: 'Genre du dirigeant principal' };
const RECOMMENDATIONS: Record<string, string> = { FAVORABLE: 'Favorable', FAVORABLE_SOUS_CONDITIONS: 'Favorable sous conditions', DEFAVORABLE: 'Défavorable' };
const DECISIONS: Record<string, string> = { APPROUVE: 'Approuvé', REJETE: 'Rejeté', COMPLEMENT_REQUIS: 'Complément demandé' };
const number = (value: string | null) => value === null ? '—' : value.replace('.', ',');

export default function ScoringQualityPage() {
  const [view, setView] = useState<Quality | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    clientApi<Quality>('/api/direction/scoring').then(setView).catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible'));
  }, []);

  return <main className={portal.main}>
    <Breadcrumbs items={[{ label: 'Direction', href: '/direction/tableau-de-bord' }, { label: 'Scoring' }]} />
    <p className={portal.eyebrow}>Aide à la décision</p>
    <h1 className={portal.title}>Qualité du scoring</h1>
    <p className={portal.lead}>Le score aide l’instruction. Il ne décide rien : le comité reste libre et responsable.</p>
    {message ? <div className={`${portal.notice} ${portal.section}`} role="status">{message}</div> : null}
    {view ? <>
      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Synthèse des scores">
        <table className={portal.table}><caption>Calculé le {new Date(view.calculeAt).toLocaleString('fr-FR')}</caption>
          <thead><tr><th>Mesure</th><th>Valeur</th></tr></thead>
          <tbody>
            <tr><td>Dossiers notés</td><td data-testid="scoring-count">{view.synthese.nombre}</td></tr>
            <tr><td>Score moyen</td><td>{number(view.synthese.moyenne)}</td></tr>
            <tr><td>Risque faible, modéré, élevé</td><td>{view.synthese.faible}, {view.synthese.modere}, {view.synthese.eleve}</td></tr>
            <tr><td>Avec au moins une donnée manquante</td><td data-testid="scoring-missing">{view.synthese.avecDonneeManquante}</td></tr>
            <tr><td>Niveau de risque dépendant des données manquantes</td><td>{view.synthese.fragiles}</td></tr>
            <tr><td>Avec une note sans provenance</td><td>{view.synthese.sansProvenance}</td></tr>
            <tr><td>Avec une note sans justification</td><td>{view.synthese.sansJustification}</td></tr>
          </tbody></table>
      </section>

      <section className={`${portal.card} ${portal.formCard} ${portal.section}`} aria-labelledby="scoring-stability">
        <h2 id="scoring-stability">Stabilité</h2>
        {view.stabilite.recalcules ? <p>{view.stabilite.recalcules} dossier(s) recalculé(s) sur {view.stabilite.suivis} : écart moyen {number(view.stabilite.ecartMoyen)} point(s), maximum {number(view.stabilite.ecartMax)}. Niveau de risque changé : {view.stabilite.changementsNiveau}.</p>
          : <p>Aucun dossier recalculé : la stabilité n’est pas encore mesurable.</p>}
      </section>

      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Écarts entre groupes">
        <p>Un écart est une question à examiner, pas la preuve d’un biais. Aucune de ces caractéristiques n’entre dans le score. Un groupe de moins de {view.effectifMinimal} dossiers n’est pas mesuré.</p>
        <table className={portal.table}><caption>Écart au score moyen, en points</caption>
          <thead><tr><th>Axe</th><th>Groupe</th><th>Dossiers</th><th>Score moyen</th><th>Écart</th><th>Recommandations favorables</th></tr></thead>
          <tbody>{view.groupes.map((row) => <tr key={`${row.axe}-${row.groupe}`}><td>{AXES[row.axe] ?? row.axe}</td><td>{row.groupe}</td><td>{row.nombre}</td>
            {row.moyenne === null ? <td colSpan={3}>Effectif insuffisant</td> : <><td>{number(row.moyenne)}</td><td>{number(row.ecart)}</td><td>{number(row.favorablePct)} %</td></>}</tr>)}</tbody></table>
      </section>

      <section className={`${portal.card} ${portal.tableCard} ${portal.section}`} tabIndex={0} role="region" aria-label="Recommandations et décisions">
        <table className={portal.table}><caption>Recommandation du modèle et dernière décision du comité</caption>
          <thead><tr><th>Recommandation</th><th>Décision humaine</th><th>Dossiers</th></tr></thead>
          <tbody>{view.decisions.map((row) => <tr key={`${row.recommandation}-${row.decision}`}><td>{RECOMMENDATIONS[row.recommandation] ?? row.recommandation}</td><td>{DECISIONS[row.decision] ?? row.decision}</td><td>{row.nombre}</td></tr>)}
            {view.decisions.length ? null : <tr><td colSpan={3}>Aucune décision sur un dossier noté.</td></tr>}</tbody></table>
      </section>
    </> : null}
  </main>;
}
