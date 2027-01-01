-- P07: machine reading of a document, field by field, always reviewed by a person. Additive only.
-- The text of the document is never stored: only the recognised values and their page.
CREATE TABLE IF NOT EXISTS document_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES dossier_documents(id),
    version_moteur VARCHAR(50) NOT NULL,
    statut VARCHAR(20) NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut IN ('EN_ATTENTE', 'EN_COURS', 'TERMINEE', 'MANUELLE')),
    motif VARCHAR(40),
    antivirus VARCHAR(20) CHECK (antivirus IN ('SAIN', 'INFECTE', 'NON_CONTROLE')),
    pages INTEGER CHECK (pages >= 0),
    demande_par UUID NOT NULL REFERENCES utilisateurs(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    demarree_at TIMESTAMPTZ,
    terminee_at TIMESTAMPTZ,
    CONSTRAINT ck_document_analyse_motif CHECK ((statut = 'MANUELLE') = (motif IS NOT NULL)),
    CONSTRAINT ck_document_analyse_fin CHECK ((statut IN ('TERMINEE', 'MANUELLE')) = (terminee_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_document_analyse_active ON document_analyses(document_id) WHERE statut IN ('EN_ATTENTE', 'EN_COURS');
CREATE INDEX IF NOT EXISTS idx_document_analyses_document ON document_analyses(document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS document_champs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analyse_id UUID NOT NULL REFERENCES document_analyses(id),
    code VARCHAR(40) NOT NULL,
    valeur VARCHAR(200),
    page INTEGER CHECK (page > 0),
    confiance VARCHAR(10) NOT NULL CHECK (confiance IN ('ELEVEE', 'MOYENNE', 'FAIBLE', 'ABSENTE')),
    format_valide BOOLEAN NOT NULL,
    coherence VARCHAR(20) NOT NULL CHECK (coherence IN ('CONCORDE', 'DIFFERENT', 'NON_COMPARABLE')),
    UNIQUE (analyse_id, code),
    CONSTRAINT ck_document_champ_absent CHECK ((confiance = 'ABSENTE') = (valeur IS NULL) AND (valeur IS NULL) = (page IS NULL))
);

CREATE TABLE IF NOT EXISTS document_champ_revues (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    champ_id UUID NOT NULL REFERENCES document_champs(id),
    decision VARCHAR(10) NOT NULL CHECK (decision IN ('CONFIRME', 'CORRIGE', 'REJETE')),
    valeur VARCHAR(200),
    motif VARCHAR(500),
    revue_par UUID NOT NULL REFERENCES utilisateurs(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_document_revue_valeur CHECK ((decision = 'REJETE') = (valeur IS NULL)),
    CONSTRAINT ck_document_revue_motif CHECK (decision = 'CONFIRME' OR LENGTH(TRIM(COALESCE(motif, ''))) >= 3)
);
CREATE INDEX IF NOT EXISTS idx_document_champ_revues_champ ON document_champ_revues(champ_id, id DESC);

CREATE OR REPLACE FUNCTION prevent_document_reading_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Document readings and reviews are append-only' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_document_champ_mutation ON document_champs;
CREATE TRIGGER trg_prevent_document_champ_mutation BEFORE UPDATE OR DELETE ON document_champs
FOR EACH ROW EXECUTE FUNCTION prevent_document_reading_mutation();
DROP TRIGGER IF EXISTS trg_prevent_document_revue_mutation ON document_champ_revues;
CREATE TRIGGER trg_prevent_document_revue_mutation BEFORE UPDATE OR DELETE ON document_champ_revues
FOR EACH ROW EXECUTE FUNCTION prevent_document_reading_mutation();
