-- P05: what a score rests on, what is missing, and every calculation kept. Additive only.
ALTER TABLE scores_dossier
    ADD COLUMN IF NOT EXISTS score_min NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS score_max NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS resultat_fragile BOOLEAN;

ALTER TABLE scores_details
    ADD COLUMN IF NOT EXISTS provenance VARCHAR(20)
        CHECK (provenance IN ('PIECE', 'DECLARATION', 'VISITE', 'ENTRETIEN', 'ANALYSE_AGENT')),
    ADD COLUMN IF NOT EXISTS donnee_manquante BOOLEAN NOT NULL DEFAULT FALSE;

-- A person's identity can never be a scoring criterion.
ALTER TABLE criteres_scoring DROP CONSTRAINT IF EXISTS ck_critere_non_sensible;
ALTER TABLE criteres_scoring ADD CONSTRAINT ck_critere_non_sensible CHECK (
    CONCAT_WS(' ', code, libelle, categorie) !~*
    '(genre|sexe|ethni|religi|nationalit|handicap|matrimoni|grossesse|origine (sociale|g[eé]ographique|familiale)|lieu de naissance|opinion politique)'
);

-- scores_dossier keeps the current score only; this table keeps each calculation with its model and its inputs.
CREATE TABLE IF NOT EXISTS scores_calculs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dossier_id UUID NOT NULL REFERENCES dossiers_financement(id),
    modele_id UUID NOT NULL REFERENCES modeles_scoring(id),
    score_total NUMERIC(6,2) NOT NULL,
    score_min NUMERIC(6,2) NOT NULL,
    score_max NUMERIC(6,2) NOT NULL,
    niveau_risque VARCHAR(30) NOT NULL,
    recommandation VARCHAR(50) NOT NULL,
    resultat_fragile BOOLEAN NOT NULL,
    details JSONB NOT NULL,
    calcule_par UUID NOT NULL REFERENCES utilisateurs(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_score_calcul_bornes CHECK (score_min <= score_total AND score_total <= score_max)
);
CREATE INDEX IF NOT EXISTS idx_scores_calculs_dossier ON scores_calculs(dossier_id, modele_id, id);

CREATE OR REPLACE FUNCTION prevent_score_calculation_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Score calculations are append-only' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_score_calculation_mutation ON scores_calculs;
CREATE TRIGGER trg_prevent_score_calculation_mutation BEFORE UPDATE OR DELETE ON scores_calculs
FOR EACH ROW EXECUTE FUNCTION prevent_score_calculation_mutation();
