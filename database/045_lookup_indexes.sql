-- P14: the load measurement showed every loan re-reading the whole repayment table. Indexes only, no data change.
-- Each CREATE INDEX blocks writes on its table while it runs: apply outside working hours on a large database.
CREATE INDEX IF NOT EXISTS idx_remboursements_financement ON remboursements(financement_id);
CREATE INDEX IF NOT EXISTS idx_dossier_historique_dossier ON dossier_statuts_historique(dossier_id, utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_dossiers_agent ON dossiers_financement(agent_responsable_id) WHERE agent_responsable_id IS NOT NULL;
