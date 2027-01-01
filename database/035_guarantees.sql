-- P04: register of guarantees given by the FODIP on a loan granted by a partner bank. Additive only.
-- A guarantee is a commitment, not a payment: it never creates a financing, an instalment or a
-- disbursement. Coverage, premium and dates are entered with their source, never defaulted here.
CREATE SEQUENCE IF NOT EXISTS garantie_numero_seq;

CREATE TABLE IF NOT EXISTS garanties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_garantie VARCHAR(50) NOT NULL UNIQUE,
    dossier_id UUID NOT NULL REFERENCES dossiers_financement(id),
    programme_id UUID NOT NULL REFERENCES programmes_fodip(id),
    entreprise_id UUID NOT NULL REFERENCES entreprises(id),
    partenaire_bancaire_id UUID NOT NULL REFERENCES partenaires_bancaires(id),
    montant_pret NUMERIC(20,2) NOT NULL CHECK (montant_pret > 0),
    quotite_pct NUMERIC(5,2) NOT NULL CHECK (quotite_pct > 0 AND quotite_pct <= 100),
    montant_garanti NUMERIC(20,2) NOT NULL CHECK (montant_garanti > 0 AND montant_garanti <= montant_pret),
    montant_prime NUMERIC(20,2) CHECK (montant_prime IS NULL OR montant_prime >= 0),
    source_reference VARCHAR(500) NOT NULL,
    date_effet DATE NOT NULL,
    date_echeance DATE NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'PROPOSEE'
        CHECK (statut IN ('PROPOSEE', 'ENGAGEE', 'REFUSEE', 'LIBERATION_DEMANDEE', 'LIBEREE')),
    proposee_par UUID NOT NULL REFERENCES utilisateurs(id),
    proposee_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decidee_par UUID REFERENCES utilisateurs(id),
    decidee_at TIMESTAMPTZ,
    motif_decision VARCHAR(500),
    liberation_demandee_par UUID REFERENCES utilisateurs(id),
    liberation_motif VARCHAR(500),
    liberee_par UUID REFERENCES utilisateurs(id),
    liberee_at TIMESTAMPTZ,
    CONSTRAINT ck_garantie_dates CHECK (date_echeance > date_effet),
    CONSTRAINT ck_garantie_decision CHECK (
        statut = 'PROPOSEE' OR (decidee_par IS NOT NULL AND decidee_at IS NOT NULL AND motif_decision IS NOT NULL)
    ),
    CONSTRAINT ck_garantie_maker_checker CHECK (statut IN ('PROPOSEE', 'REFUSEE') OR decidee_par <> proposee_par),
    CONSTRAINT ck_garantie_liberation CHECK (
        statut NOT IN ('LIBERATION_DEMANDEE', 'LIBEREE')
        OR (liberation_demandee_par IS NOT NULL AND liberation_motif IS NOT NULL)
    ),
    CONSTRAINT ck_garantie_liberation_maker_checker CHECK (
        statut <> 'LIBEREE'
        OR (liberee_par IS NOT NULL AND liberee_at IS NOT NULL AND liberee_par <> liberation_demandee_par)
    )
);

-- One live guarantee per application: a refused or released one can be replaced.
CREATE UNIQUE INDEX IF NOT EXISTS uq_garanties_dossier_active
    ON garanties(dossier_id) WHERE statut NOT IN ('REFUSEE', 'LIBEREE');
CREATE INDEX IF NOT EXISTS idx_garanties_programme ON garanties(programme_id, statut);
CREATE INDEX IF NOT EXISTS idx_garanties_banque ON garanties(partenaire_bancaire_id, statut);

-- The terms never change after the proposal, and a status only follows the documented path.
CREATE OR REPLACE FUNCTION prevent_guarantee_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF (NEW.numero_garantie, NEW.dossier_id, NEW.programme_id, NEW.entreprise_id, NEW.partenaire_bancaire_id,
        NEW.montant_pret, NEW.quotite_pct, NEW.montant_garanti, NEW.montant_prime, NEW.source_reference,
        NEW.date_effet, NEW.date_echeance, NEW.proposee_par, NEW.proposee_at)
       IS DISTINCT FROM
       (OLD.numero_garantie, OLD.dossier_id, OLD.programme_id, OLD.entreprise_id, OLD.partenaire_bancaire_id,
        OLD.montant_pret, OLD.quotite_pct, OLD.montant_garanti, OLD.montant_prime, OLD.source_reference,
        OLD.date_effet, OLD.date_echeance, OLD.proposee_par, OLD.proposee_at)
       OR (OLD.statut, NEW.statut) NOT IN (
           ('PROPOSEE', 'ENGAGEE'), ('PROPOSEE', 'REFUSEE'), ('ENGAGEE', 'LIBERATION_DEMANDEE'),
           ('LIBERATION_DEMANDEE', 'ENGAGEE'), ('LIBERATION_DEMANDEE', 'LIBEREE')
       ) THEN
        RAISE EXCEPTION 'Guarantee terms or status cannot be modified this way' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_guarantee_mutation ON garanties;
CREATE TRIGGER trg_prevent_guarantee_mutation
BEFORE UPDATE ON garanties
FOR EACH ROW
EXECUTE FUNCTION prevent_guarantee_mutation();

INSERT INTO permissions (code, description)
VALUES
  ('guarantee.read', 'Lire le registre des garanties'),
  ('guarantee.manage', 'Proposer, décider et libérer une garantie')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id
FROM (VALUES
    ('DIRECTION_FODIP', 'guarantee.read'),
    ('DIRECTION_FODIP', 'guarantee.manage'),
    ('ANALYSTE', 'guarantee.read'),
    ('AUDITEUR', 'guarantee.read')
) AS mapping(role_code, permission_code)
JOIN roles role ON role.code = mapping.role_code
JOIN permissions permission ON permission.code = mapping.permission_code
ON CONFLICT DO NOTHING;
