-- Local Docker/CI demonstration only: a synthetic guarantee programme. It is closed to new
-- applications, so the public catalogue and its journeys keep the same programmes.
INSERT INTO programmes_fodip (id, code, nom, description, enveloppe_totale, type_produit, statut)
VALUES ('40000000-0000-4000-8000-000000000009', 'DEMO-GARANTIE', 'Programme de garantie (démonstration)',
        'Données synthétiques, sans valeur contractuelle', 1000000000, 'GARANTIE', 'CLOTURE')
ON CONFLICT (code) DO NOTHING;

INSERT INTO dossiers_financement (
    id, numero_dossier, entreprise_id, programme_id, montant_demande, apport_personnel,
    objet_financement, nombre_emplois_prevus, statut, date_soumission
)
VALUES
    ('60000000-0000-4000-8000-000000000091', 'FODIP-2026-DEMO-GAR1', '30000000-0000-4000-8000-000000000002',
     '40000000-0000-4000-8000-000000000009', 200000000, 20000000, 'Prêt bancaire garanti (synthétique)', 3, 'APPROUVE', NOW() - INTERVAL '90 days'),
    ('60000000-0000-4000-8000-000000000092', 'FODIP-2026-DEMO-GAR2', '30000000-0000-4000-8000-000000000003',
     '40000000-0000-4000-8000-000000000009', 100000000, 10000000, 'Prêt bancaire à garantir (synthétique)', 2, 'APPROUVE', NOW() - INTERVAL '40 days')
ON CONFLICT (numero_dossier) DO NOTHING;

INSERT INTO decisions_comite (id, dossier_id, decision, montant_approuve, taux_interet, duree_mois, commentaire, date_decision, created_by)
VALUES
    ('72000000-0000-4000-8000-000000000091', '60000000-0000-4000-8000-000000000091', 'APPROUVE', 200000000, 8, 24,
     'Décision synthétique', NOW() - INTERVAL '80 days', '50000000-0000-4000-8000-000000000003'),
    ('72000000-0000-4000-8000-000000000092', '60000000-0000-4000-8000-000000000092', 'APPROUVE', 100000000, 8, 24,
     'Décision synthétique', NOW() - INTERVAL '30 days', '50000000-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

INSERT INTO garanties (
    id, numero_garantie, dossier_id, programme_id, entreprise_id, partenaire_bancaire_id, montant_pret, quotite_pct,
    montant_garanti, source_reference, date_effet, date_echeance, statut, proposee_par, decidee_par, decidee_at, motif_decision
)
VALUES (
    '85000000-0000-4000-8000-000000000001', 'GAR-DEMO-000001', '60000000-0000-4000-8000-000000000091',
    '40000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001',
    200000000, 50, 100000000, 'Convention synthétique de démonstration', CURRENT_DATE - 70, CURRENT_DATE + 660, 'ENGAGEE',
    '50000000-0000-4000-8000-000000000004', '59000000-0000-4000-8000-000000000004', NOW() - INTERVAL '70 days', 'Décision synthétique'
)
ON CONFLICT (numero_garantie) DO NOTHING;
