-- P10: one row per business fact, so a total, its breakdown, its detail and its export cannot diverge.
-- Each fact carries the date it happened. Additive only: existing views are untouched.
CREATE OR REPLACE VIEW analytics.vw_indicator_facts AS
WITH fact AS (
    SELECT 'DEMANDE'::TEXT AS indicateur, dossier.id AS objet_id, dossier.numero_dossier::TEXT AS reference,
        dossier.date_soumission::DATE AS date_fait, dossier.montant_demande AS montant,
        dossier.id AS dossier_id, NULL::UUID AS banque_id
    FROM dossiers_financement dossier WHERE dossier.statut <> 'BROUILLON' AND dossier.date_soumission IS NOT NULL
    UNION ALL
    -- Only the latest committee decision of an application counts.
    SELECT CASE decision.decision WHEN 'APPROUVE' THEN 'ACCORDE' ELSE 'REFUSE' END, dossier.id, dossier.numero_dossier::TEXT,
        decision.date_decision::DATE, CASE decision.decision WHEN 'APPROUVE' THEN COALESCE(decision.montant_approuve, 0) ELSE dossier.montant_demande END,
        dossier.id, NULL
    FROM dossiers_financement dossier
    CROSS JOIN LATERAL (SELECT latest.decision, latest.montant_approuve, latest.date_decision FROM decisions_comite latest
        WHERE latest.dossier_id = dossier.id ORDER BY latest.date_decision DESC, latest.created_at DESC LIMIT 1) decision
    WHERE decision.decision IN ('APPROUVE', 'REJETE')
    UNION ALL
    SELECT 'DECAISSE', versement.id, financement.numero_financement::TEXT, versement.date_effective, versement.montant,
        financement.dossier_id, financement.banque_partenaire_id
    FROM decaissements versement JOIN financements financement ON financement.id = versement.financement_id
    WHERE versement.statut = 'EFFECTUE'
    UNION ALL
    SELECT 'REMBOURSE', paiement.id, financement.numero_financement::TEXT, paiement.date_paiement, paiement.montant_paye,
        financement.dossier_id, financement.banque_partenaire_id
    FROM remboursements paiement JOIN financements financement ON financement.id = paiement.financement_id
    UNION ALL
    SELECT 'ECHU', echeance.id, financement.numero_financement::TEXT, echeance.date_echeance, echeance.montant_total_du,
        financement.dossier_id, financement.banque_partenaire_id
    FROM echeances echeance JOIN financements financement ON financement.id = echeance.financement_id
    WHERE echeance.date_echeance < CURRENT_DATE
    UNION ALL
    -- What was paid on those same instalments, never more than what was due.
    SELECT 'ECHU_REGLE', echeance.id, financement.numero_financement::TEXT, echeance.date_echeance,
        LEAST(echeance.montant_total_du, COALESCE((SELECT SUM(paiement.montant_paye) FROM remboursements paiement WHERE paiement.echeance_id = echeance.id), 0)),
        financement.dossier_id, financement.banque_partenaire_id
    FROM echeances echeance JOIN financements financement ON financement.id = echeance.financement_id
    WHERE echeance.date_echeance < CURRENT_DATE
    UNION ALL
    -- Exposure is a situation today, not an event: it has no date.
    SELECT CASE exposition.nature WHEN 'PRET' THEN 'EXPOSITION_PRET' ELSE 'EXPOSITION_GARANTIE' END, exposition.id, exposition.numero::TEXT,
        NULL, exposition.exposition, COALESCE(financement.dossier_id, garantie.dossier_id), exposition.banque_id
    FROM analytics.vw_risk_exposure exposition
    LEFT JOIN financements financement ON exposition.nature = 'PRET' AND financement.id = exposition.id
    LEFT JOIN garanties garantie ON exposition.nature = 'GARANTIE' AND garantie.id = exposition.id
    WHERE exposition.exposition > 0
)
SELECT fact.indicateur, fact.objet_id, fact.reference, fact.date_fait, fact.montant,
    entreprise.id AS entreprise_id, entreprise.raison_sociale,
    region.id AS region_id, region.nom AS region, secteur.id AS secteur_id, secteur.nom AS secteur,
    programme.id AS programme_id, programme.nom AS programme, programme.type_produit AS produit,
    banque.id AS banque_id, banque.raison_sociale AS banque
FROM fact
JOIN dossiers_financement dossier ON dossier.id = fact.dossier_id
JOIN entreprises entreprise ON entreprise.id = dossier.entreprise_id
LEFT JOIN regions region ON region.id = entreprise.region_id
LEFT JOIN secteurs_activite secteur ON secteur.id = entreprise.secteur_id
LEFT JOIN programmes_fodip programme ON programme.id = dossier.programme_id
LEFT JOIN partenaires_bancaires banque ON banque.id = fact.banque_id;
