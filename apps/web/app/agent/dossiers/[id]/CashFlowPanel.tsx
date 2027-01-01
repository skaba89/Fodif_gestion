'use client';

import { useState } from 'react';
import { clientApi } from '../../../../lib/client-api';
import Button from '../../../_shared/Button';
import CashFlowTable, { type CashFlowMonth } from '../../../_shared/CashFlowTable';
import workspace from '../../InstructionWorkspace.module.css';

/** Read on request only. It feeds no score and no decision. */
export default function CashFlowPanel({ dossierId }: { dossierId: string }) {
  const [view, setView] = useState<{ mois: CashFlowMonth[]; moisManquants: string[] } | null>(null);
  const [message, setMessage] = useState('');
  return <section className={workspace.panel} aria-labelledby="cash-flow-title">
    <div className={workspace.panelHeader}><div><h2 id="cash-flow-title">Trésorerie mensuelle</h2><p>Totaux fournis librement par la PME. Leur absence n’est pas un motif de refus.</p></div></div>
    {view ? <CashFlowTable mois={view.mois} moisManquants={view.moisManquants} />
      : <Button variant="outline" onClick={() => { clientApi<NonNullable<typeof view>>(`/api/agent/dossiers/${dossierId}/tresorerie`).then(setView).catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible')); }}>Afficher la trésorerie</Button>}
    <div role="status">{message}</div>
  </section>;
}
