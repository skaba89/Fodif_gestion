-- Synthetic volume for scripts/load-test.sh. Disposable database only: never run it anywhere else.
BEGIN;
CREATE TEMP TABLE charge AS
SELECT n, gen_random_uuid() AS entreprise_id, gen_random_uuid() AS dossier_id, gen_random_uuid() AS financement_id FROM generate_series(1, 5000) n;

INSERT INTO entreprises (id, code_fodip, raison_sociale, nombre_employes, region_id, secteur_id)
SELECT entreprise_id, 'CHARGE-' || n, 'Entreprise fictive de charge ' || n, n % 80,
  (SELECT id FROM regions ORDER BY id OFFSET n % (SELECT COUNT(*) FROM regions) LIMIT 1),
  (SELECT id FROM secteurs_activite ORDER BY id OFFSET n % (SELECT COUNT(*) FROM secteurs_activite) LIMIT 1)
FROM charge;

INSERT INTO dossiers_financement (id, numero_dossier, entreprise_id, montant_demande, objet_financement, statut, date_soumission, programme_id)
SELECT dossier_id, 'CHARGE-' || n, entreprise_id, 1000000 + n * 1000, 'Dossier fictif de charge',
  CASE WHEN n <= 1500 THEN 'APPROUVE' WHEN n <= 4000 THEN 'SOUMIS' ELSE 'REJETE' END, NOW() - (n % 700) * INTERVAL '1 day',
  (SELECT id FROM programmes_fodip ORDER BY id LIMIT 1)
FROM charge;

INSERT INTO scores_dossier (dossier_id, modele_id, score_total, niveau_risque, recommandation)
SELECT dossier_id, (SELECT id FROM modeles_scoring WHERE code = 'SCORING-PME' AND version = 1), 40 + n % 60, 'MODERE', 'FAVORABLE_SOUS_CONDITIONS'
FROM charge WHERE n <= 1500 OR n > 4000;
INSERT INTO decisions_comite (dossier_id, decision, montant_approuve, date_decision)
SELECT dossier_id, CASE WHEN n <= 1500 THEN 'APPROUVE' ELSE 'REJETE' END, CASE WHEN n <= 1500 THEN 1000000 END, NOW() - (n % 600) * INTERVAL '1 day'
FROM charge WHERE n <= 1500 OR n > 4000;

INSERT INTO financements (id, numero_financement, dossier_id, entreprise_id, montant_accorde, statut)
SELECT financement_id, 'CHARGE-' || n, dossier_id, entreprise_id, 1000000, 'ACTIF' FROM charge WHERE n <= 1500;
INSERT INTO decaissements (financement_id, numero_decaissement, montant, date_prevue, date_effective, reference_bancaire, statut)
SELECT financement_id, tranche, 400000, CURRENT_DATE - 300, CURRENT_DATE - 300, 'CHARGE-' || n || '-' || tranche, 'EFFECTUE'
FROM charge CROSS JOIN generate_series(1, 2) tranche WHERE n <= 1500;
INSERT INTO echeances (financement_id, numero_echeance, date_echeance, capital_du, interet_du, montant_total_du)
SELECT financement_id, mois, CURRENT_DATE - 270 + mois * 30, 60000, 5000, 65000
FROM charge CROSS JOIN generate_series(1, 12) mois WHERE n <= 1500;
INSERT INTO remboursements (financement_id, echeance_id, montant_paye, date_paiement)
SELECT echeance.financement_id, echeance.id, 65000, echeance.date_echeance
FROM echeances echeance JOIN charge ON charge.financement_id = echeance.financement_id WHERE echeance.numero_echeance <= 2 + charge.n % 7;
COMMIT;
ANALYZE;
