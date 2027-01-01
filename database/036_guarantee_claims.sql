-- P04 lot 2: claims on a guarantee, indemnities and recoveries. Additive only.
-- An operation records what was paid or received outside the application: no payment is ever sent.
CREATE TABLE IF NOT EXISTS garantie_appels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garantie_id UUID NOT NULL REFERENCES garanties(id),
    reference_banque VARCHAR(100) NOT NULL,
    date_defaut DATE NOT NULL,
    montant_reclame NUMERIC(20,2) NOT NULL CHECK (montant_reclame > 0),
    motif VARCHAR(500) NOT NULL,
    statut VARCHAR(20) NOT NULL DEFAULT 'DECLARE' CHECK (statut IN ('DECLARE', 'ACCEPTE', 'REJETE')),
    montant_accepte NUMERIC(20,2),
    declare_par UUID NOT NULL REFERENCES utilisateurs(id),
    declare_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decide_par UUID REFERENCES utilisateurs(id),
    decide_at TIMESTAMPTZ,
    motif_decision VARCHAR(500),
    CONSTRAINT uq_garantie_appel_reference UNIQUE (garantie_id, reference_banque),
    CONSTRAINT ck_garantie_appel_decision CHECK (
        (statut = 'DECLARE' AND decide_par IS NULL AND montant_accepte IS NULL)
        OR (statut <> 'DECLARE' AND decide_par IS NOT NULL AND decide_at IS NOT NULL AND motif_decision IS NOT NULL
            AND decide_par <> declare_par)
    ),
    CONSTRAINT ck_garantie_appel_montant CHECK (
        (statut = 'ACCEPTE') = (montant_accepte IS NOT NULL)
        AND (montant_accepte IS NULL OR (montant_accepte > 0 AND montant_accepte <= montant_reclame))
    )
);

CREATE TABLE IF NOT EXISTS garantie_operations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appel_id UUID NOT NULL REFERENCES garantie_appels(id),
    type_operation VARCHAR(20) NOT NULL CHECK (type_operation IN ('INDEMNISATION', 'RECOUVREMENT')),
    montant NUMERIC(20,2) NOT NULL CHECK (montant > 0),
    date_operation DATE NOT NULL,
    reference VARCHAR(100) NOT NULL,
    statut VARCHAR(20) NOT NULL DEFAULT 'A_VALIDER' CHECK (statut IN ('A_VALIDER', 'VALIDEE', 'REJETEE')),
    saisie_par UUID NOT NULL REFERENCES utilisateurs(id),
    saisie_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    controle_par UUID REFERENCES utilisateurs(id),
    controle_at TIMESTAMPTZ,
    CONSTRAINT ck_garantie_operation_controle CHECK (
        (statut = 'A_VALIDER' AND controle_par IS NULL)
        OR (statut <> 'A_VALIDER' AND controle_par IS NOT NULL AND controle_at IS NOT NULL)
    ),
    CONSTRAINT ck_garantie_operation_maker_checker CHECK (statut <> 'VALIDEE' OR controle_par <> saisie_par)
);
-- A rejected entry can be typed again with the same reference.
CREATE UNIQUE INDEX IF NOT EXISTS uq_garantie_operation_reference
    ON garantie_operations(appel_id, type_operation, reference) WHERE statut <> 'REJETEE';
CREATE INDEX IF NOT EXISTS idx_garantie_appels_garantie ON garantie_appels(garantie_id);

-- What was declared never changes, and a decision is final.
CREATE OR REPLACE FUNCTION prevent_guarantee_claim_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.statut <> 'DECLARE'
       OR (NEW.garantie_id, NEW.reference_banque, NEW.date_defaut, NEW.montant_reclame, NEW.motif, NEW.declare_par, NEW.declare_at)
          IS DISTINCT FROM
          (OLD.garantie_id, OLD.reference_banque, OLD.date_defaut, OLD.montant_reclame, OLD.motif, OLD.declare_par, OLD.declare_at) THEN
        RAISE EXCEPTION 'Guarantee claim cannot be modified' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION prevent_guarantee_operation_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.statut <> 'A_VALIDER'
       OR (NEW.appel_id, NEW.type_operation, NEW.montant, NEW.date_operation, NEW.reference, NEW.saisie_par, NEW.saisie_at)
          IS DISTINCT FROM
          (OLD.appel_id, OLD.type_operation, OLD.montant, OLD.date_operation, OLD.reference, OLD.saisie_par, OLD.saisie_at) THEN
        RAISE EXCEPTION 'Guarantee operation cannot be modified' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_guarantee_claim_mutation ON garantie_appels;
CREATE TRIGGER trg_prevent_guarantee_claim_mutation BEFORE UPDATE ON garantie_appels
FOR EACH ROW EXECUTE FUNCTION prevent_guarantee_claim_mutation();
DROP TRIGGER IF EXISTS trg_prevent_guarantee_operation_mutation ON garantie_operations;
CREATE TRIGGER trg_prevent_guarantee_operation_mutation BEFORE UPDATE ON garantie_operations
FOR EACH ROW EXECUTE FUNCTION prevent_guarantee_operation_mutation();

INSERT INTO permissions (code, description)
VALUES ('guarantee.claim', 'Suivre ses garanties et déclarer un appel (banque partenaire)')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id
FROM (VALUES ('PARTENAIRE_BANCAIRE', 'guarantee.claim'), ('COMITE_FINANCEMENT', 'guarantee.read')) AS mapping(role_code, permission_code)
JOIN roles role ON role.code = mapping.role_code
JOIN permissions permission ON permission.code = mapping.permission_code
ON CONFLICT DO NOTHING;
