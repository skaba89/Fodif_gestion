-- P03: financial product of a programme and its bank credit lines. Additive only.
-- A programme stays the "guichet"; its envelope and rule versions are unchanged. Existing
-- programmes keep type_produit NULL: no product is guessed on behalf of the FODIP.
ALTER TABLE programmes_fodip
    ADD COLUMN IF NOT EXISTS type_produit VARCHAR(30)
        CHECK (type_produit IS NULL OR type_produit IN ('PRET_DIRECT', 'GARANTIE', 'COFINANCEMENT', 'ASSISTANCE'));

CREATE TABLE IF NOT EXISTS programme_lignes_bancaires (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    programme_id UUID NOT NULL REFERENCES programmes_fodip(id),
    partenaire_bancaire_id UUID NOT NULL REFERENCES partenaires_bancaires(id),
    reference_convention VARCHAR(100) NOT NULL,
    source_reference VARCHAR(500) NOT NULL,
    montant NUMERIC(20,2) NOT NULL CHECK (montant > 0),
    effective_from DATE NOT NULL,
    effective_to DATE,
    statut VARCHAR(20) NOT NULL DEFAULT 'BROUILLON' CHECK (statut IN ('BROUILLON', 'VALIDEE', 'ARCHIVEE')),
    prepared_by UUID NOT NULL REFERENCES utilisateurs(id),
    approved_by UUID REFERENCES utilisateurs(id),
    approved_at TIMESTAMPTZ,
    archived_by UUID REFERENCES utilisateurs(id),
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_programme_ligne_convention UNIQUE (programme_id, partenaire_bancaire_id, reference_convention),
    CONSTRAINT ck_programme_ligne_dates CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT ck_programme_ligne_maker_checker CHECK (approved_by IS NULL OR approved_by <> prepared_by),
    CONSTRAINT ck_programme_ligne_validation CHECK (
        statut <> 'VALIDEE' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_programme_lignes_programme
    ON programme_lignes_bancaires(programme_id, created_at DESC);

-- The terms of a line never change: a new convention or amendment is a new line.
CREATE OR REPLACE FUNCTION prevent_programme_bank_line_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF (NEW.programme_id, NEW.partenaire_bancaire_id, NEW.reference_convention, NEW.source_reference,
        NEW.montant, NEW.effective_from, NEW.effective_to, NEW.prepared_by)
       IS DISTINCT FROM
       (OLD.programme_id, OLD.partenaire_bancaire_id, OLD.reference_convention, OLD.source_reference,
        OLD.montant, OLD.effective_from, OLD.effective_to, OLD.prepared_by)
       OR OLD.statut = 'ARCHIVEE' THEN
        RAISE EXCEPTION 'Programme bank line terms cannot be modified' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_programme_bank_line_mutation ON programme_lignes_bancaires;
CREATE TRIGGER trg_prevent_programme_bank_line_mutation
BEFORE UPDATE ON programme_lignes_bancaires
FOR EACH ROW
EXECUTE FUNCTION prevent_programme_bank_line_mutation();
