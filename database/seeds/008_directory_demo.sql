-- Local Docker/CI demonstration only: a synthetic need of another company, already checked.
INSERT INTO annuaire_publications (
    id, type, entreprise_id, titre, description, maillon, contact_email, date_limite, statut, accord_version, accord_par, decide_par, decide_at
)
VALUES (
    '91000000-0000-4000-8000-000000000001', 'BESOIN', '30000000-0000-4000-8000-000000000002', 'Emballages pour fruits séchés (fictif)',
    'Recherche un fournisseur de sachets alimentaires pour une production fictive de fruits séchés.', 'APPROVISIONNEMENT',
    'achats@kindia-fruits.example', CURRENT_DATE + 365, 'PUBLIEE', '2027-01', '59000000-0000-4000-8000-000000000001',
    '59000000-0000-4000-8000-000000000002', NOW()
)
ON CONFLICT (id) DO NOTHING;
