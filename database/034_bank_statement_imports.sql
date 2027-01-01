-- P08: controlled import of bank statements. Additive only: existing movements and matches are
-- unchanged. A file waits for a second Direction account before any movement is created.
CREATE TABLE IF NOT EXISTS imports_releves_bancaires (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partenaire_bancaire_id UUID NOT NULL REFERENCES partenaires_bancaires(id),
    nom_fichier VARCHAR(255) NOT NULL,
    empreinte_sha256 CHAR(64) NOT NULL,
    format VARCHAR(50) NOT NULL,
    lignes JSONB NOT NULL CHECK (jsonb_typeof(lignes) = 'array' AND jsonb_array_length(lignes) > 0),
    total_debit NUMERIC(20,2) NOT NULL CHECK (total_debit >= 0),
    total_credit NUMERIC(20,2) NOT NULL CHECK (total_credit >= 0),
    statut VARCHAR(20) NOT NULL DEFAULT 'EN_CONTROLE' CHECK (statut IN ('EN_CONTROLE', 'INTEGRE', 'REJETE')),
    importe_par UUID NOT NULL REFERENCES utilisateurs(id),
    importe_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    controle_par UUID REFERENCES utilisateurs(id),
    controle_at TIMESTAMPTZ,
    motif_rejet VARCHAR(500),
    nb_integrees INTEGER,
    CONSTRAINT ck_import_releve_controle CHECK (
        (statut = 'EN_CONTROLE' AND controle_par IS NULL AND controle_at IS NULL)
        OR (statut <> 'EN_CONTROLE' AND controle_par IS NOT NULL AND controle_at IS NOT NULL)
    ),
    CONSTRAINT ck_import_releve_maker_checker CHECK (statut <> 'INTEGRE' OR controle_par <> importe_par),
    CONSTRAINT ck_import_releve_rejet CHECK (statut <> 'REJETE' OR motif_rejet IS NOT NULL)
);

-- The same file cannot be imported twice for a bank, unless its first import was rejected.
CREATE UNIQUE INDEX IF NOT EXISTS uq_imports_releves_empreinte
    ON imports_releves_bancaires(partenaire_bancaire_id, empreinte_sha256) WHERE statut <> 'REJETE';
CREATE INDEX IF NOT EXISTS idx_imports_releves_date ON imports_releves_bancaires(importe_at DESC);

-- What the second account controls is exactly what was imported, and its decision is final.
CREATE OR REPLACE FUNCTION prevent_bank_statement_import_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.statut <> 'EN_CONTROLE'
       OR (NEW.partenaire_bancaire_id, NEW.nom_fichier, NEW.empreinte_sha256, NEW.format, NEW.lignes,
           NEW.total_debit, NEW.total_credit, NEW.importe_par, NEW.importe_at)
          IS DISTINCT FROM
          (OLD.partenaire_bancaire_id, OLD.nom_fichier, OLD.empreinte_sha256, OLD.format, OLD.lignes,
           OLD.total_debit, OLD.total_credit, OLD.importe_par, OLD.importe_at) THEN
        RAISE EXCEPTION 'Bank statement import cannot be modified' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_bank_statement_import_mutation ON imports_releves_bancaires;
CREATE TRIGGER trg_prevent_bank_statement_import_mutation
BEFORE UPDATE ON imports_releves_bancaires
FOR EACH ROW
EXECUTE FUNCTION prevent_bank_statement_import_mutation();
