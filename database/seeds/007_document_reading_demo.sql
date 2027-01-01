-- Local Docker/CI demonstration only. Assigned to the qualification Agent and waiting for a document
-- from its company, so the journey crosses the same ownership boundaries as production.
INSERT INTO dossiers_financement (
    id, numero_dossier, entreprise_id, programme_id, montant_demande, apport_personnel,
    objet_financement, nombre_emplois_prevus, statut, date_soumission, agent_responsable_id
)
VALUES (
    '60000000-0000-4000-8000-000000000009', 'FODIP-2026-QUAL09', '30000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000001', 90000000, 15000000, 'Lecture de pièces (synthétique)', 2,
    'COMPLEMENT_REQUIS', NOW() - INTERVAL '1 day', '59000000-0000-4000-8000-000000000002'
)
ON CONFLICT (numero_dossier) DO NOTHING;
