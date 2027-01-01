-- P05: portfolio exposure, approved alert thresholds and dated snapshots. Additive only.
-- One row per loan or guarantee. A payment covers the interest of its instalment first, then its
-- capital: the exposure is never understated. Payments without an instalment are not deducted.
CREATE OR REPLACE VIEW analytics.vw_risk_exposure AS
WITH instalment AS (
    SELECT echeance.financement_id, echeance.date_echeance, echeance.montant_total_du,
        COALESCE(SUM(paiement.montant_paye), 0) AS paye,
        LEAST(echeance.capital_du, GREATEST(COALESCE(SUM(paiement.montant_paye), 0) - echeance.interet_du, 0)) AS capital_paye
    FROM echeances echeance
    LEFT JOIN remboursements paiement ON paiement.echeance_id = echeance.id
    -- Every column is listed: relying on the primary key makes pg_dump split the view and fail to restore it.
    GROUP BY echeance.id, echeance.financement_id, echeance.date_echeance, echeance.montant_total_du, echeance.capital_du, echeance.interet_du
), loan AS (
    SELECT financement_id, SUM(capital_paye) AS capital_paye,
        COALESCE(SUM(montant_total_du - paye) FILTER (WHERE date_echeance < CURRENT_DATE AND paye < montant_total_du), 0) AS retard,
        COALESCE(CURRENT_DATE - MIN(date_echeance) FILTER (WHERE date_echeance < CURRENT_DATE AND paye < montant_total_du), 0) AS jours_retard
    FROM instalment GROUP BY financement_id
), exposure AS (
    SELECT 'PRET'::TEXT AS nature, financement.id, financement.numero_financement AS numero, financement.entreprise_id,
        financement.banque_partenaire_id AS banque_id, dossier.programme_id,
        GREATEST(COALESCE((SELECT SUM(montant) FROM decaissements WHERE financement_id = financement.id AND statut = 'EFFECTUE'), 0)
          - COALESCE(loan.capital_paye, 0), 0) AS exposition,
        COALESCE(loan.retard, 0) AS retard, COALESCE(loan.jours_retard, 0) AS jours_retard
    FROM financements financement
    JOIN dossiers_financement dossier ON dossier.id = financement.dossier_id
    LEFT JOIN loan ON loan.financement_id = financement.id
    UNION ALL
    -- Engaged: the whole cover, less what was recovered. Released: indemnities not yet recovered.
    SELECT 'GARANTIE', garantie.id, garantie.numero_garantie, garantie.entreprise_id, garantie.partenaire_bancaire_id, garantie.programme_id,
        GREATEST(CASE WHEN garantie.statut = 'LIBEREE' THEN operation.indemnites ELSE garantie.montant_garanti END - operation.recouvrements, 0), 0, 0
    FROM garanties garantie
    CROSS JOIN LATERAL (
        SELECT COALESCE(SUM(montant) FILTER (WHERE type_operation = 'INDEMNISATION'), 0) AS indemnites,
            COALESCE(SUM(montant) FILTER (WHERE type_operation = 'RECOUVREMENT'), 0) AS recouvrements
        FROM garantie_operations op JOIN garantie_appels appel ON appel.id = op.appel_id
        WHERE appel.garantie_id = garantie.id AND op.statut = 'VALIDEE'
    ) operation
    WHERE garantie.statut IN ('ENGAGEE', 'LIBERATION_DEMANDEE', 'LIBEREE')
)
SELECT exposure.nature, exposure.id, exposure.numero, exposure.entreprise_id, entreprise.raison_sociale,
    entreprise.region_id, region.nom AS region, entreprise.secteur_id, secteur.nom AS secteur,
    exposure.banque_id, banque.raison_sociale AS banque, exposure.programme_id,
    exposure.exposition, exposure.retard, exposure.jours_retard
FROM exposure
JOIN entreprises entreprise ON entreprise.id = exposure.entreprise_id
LEFT JOIN regions region ON region.id = entreprise.region_id
LEFT JOIN secteurs_activite secteur ON secteur.id = entreprise.secteur_id
LEFT JOIN partenaires_bancaires banque ON banque.id = exposure.banque_id
WHERE exposure.exposition > 0 OR exposure.retard > 0;

CREATE TABLE IF NOT EXISTS risque_seuils (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    indicateur VARCHAR(20) NOT NULL CHECK (indicateur IN ('EMPRUNTEUR', 'BANQUE', 'SECTEUR', 'REGION', 'RETARD_90')),
    seuil_pct NUMERIC(5,2) NOT NULL CHECK (seuil_pct > 0 AND seuil_pct <= 100),
    source_reference VARCHAR(500) NOT NULL,
    statut VARCHAR(20) NOT NULL DEFAULT 'PROPOSE' CHECK (statut IN ('PROPOSE', 'ACTIF', 'REFUSE', 'REMPLACE')),
    propose_par UUID NOT NULL REFERENCES utilisateurs(id),
    propose_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decide_par UUID REFERENCES utilisateurs(id),
    decide_at TIMESTAMPTZ,
    CONSTRAINT ck_risque_seuil_decision CHECK ((statut = 'PROPOSE') = (decide_par IS NULL)),
    CONSTRAINT ck_risque_seuil_maker_checker CHECK (statut NOT IN ('ACTIF', 'REMPLACE') OR decide_par <> propose_par)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_risque_seuil_actif ON risque_seuils(indicateur) WHERE statut = 'ACTIF';

CREATE TABLE IF NOT EXISTS risque_instantanes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contenu JSONB NOT NULL,
    exposition_totale NUMERIC(24,2) NOT NULL,
    cree_par UUID NOT NULL REFERENCES utilisateurs(id),
    cree_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE OR REPLACE FUNCTION prevent_risk_snapshot_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Risk snapshots are immutable' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_risk_snapshot_mutation ON risque_instantanes;
CREATE TRIGGER trg_prevent_risk_snapshot_mutation BEFORE UPDATE OR DELETE ON risque_instantanes
FOR EACH ROW EXECUTE FUNCTION prevent_risk_snapshot_mutation();

INSERT INTO permissions (code, description)
VALUES ('risk.read', 'Lire l’exposition et les alertes du portefeuille'), ('risk.manage', 'Proposer et décider les seuils, figer un instantané')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;
INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id
FROM (VALUES ('DIRECTION_FODIP', 'risk.read'), ('DIRECTION_FODIP', 'risk.manage'), ('ANALYSTE', 'risk.read'), ('AUDITEUR', 'risk.read'))
    AS mapping(role_code, permission_code)
JOIN roles role ON role.code = mapping.role_code
JOIN permissions permission ON permission.code = mapping.permission_code
ON CONFLICT DO NOTHING;
