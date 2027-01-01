-- P11: field visits. The agent's report is a proposal; only a validated report becomes an impact record. Additive only.
CREATE TABLE IF NOT EXISTS visites_terrain (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    financement_id UUID NOT NULL REFERENCES financements(id),
    agent_id UUID NOT NULL REFERENCES utilisateurs(id),
    date_prevue DATE NOT NULL,
    objet VARCHAR(300) NOT NULL CHECK (LENGTH(TRIM(objet)) >= 3),
    statut VARCHAR(20) NOT NULL DEFAULT 'PLANIFIEE' CHECK (statut IN ('PLANIFIEE', 'TRANSMISE', 'A_CORRIGER', 'VALIDEE', 'ANNULEE')),
    -- Number of the last report received. A sender states the revision it started from.
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    motif VARCHAR(500),
    impact_id UUID REFERENCES suivis_impact(id),
    cree_par UUID NOT NULL REFERENCES utilisateurs(id),
    decide_par UUID REFERENCES utilisateurs(id),
    decide_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_visite_decision CHECK ((decide_par IS NULL) = (decide_at IS NULL)),
    CONSTRAINT ck_visite_separation CHECK (cree_par <> agent_id AND (decide_par IS NULL OR decide_par <> agent_id)),
    CONSTRAINT ck_visite_impact CHECK ((statut = 'VALIDEE') = (impact_id IS NOT NULL)),
    CONSTRAINT ck_visite_motif CHECK (statut NOT IN ('A_CORRIGER', 'ANNULEE') OR LENGTH(TRIM(COALESCE(motif, ''))) >= 3)
);
CREATE INDEX IF NOT EXISTS idx_visites_terrain_agent ON visites_terrain(agent_id, statut, date_prevue);
CREATE INDEX IF NOT EXISTS idx_visites_terrain_date ON visites_terrain(date_prevue DESC, id);

CREATE TABLE IF NOT EXISTS visite_rapports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visite_id UUID NOT NULL REFERENCES visites_terrain(id),
    revision INTEGER NOT NULL CHECK (revision > 0),
    -- Chosen by the device: sending the same report twice stores it once.
    cle UUID NOT NULL UNIQUE,
    date_visite DATE NOT NULL,
    periode DATE NOT NULL,
    consentement BOOLEAN NOT NULL CHECK (consentement),
    nombre_employes INTEGER CHECK (nombre_employes >= 0),
    emplois_femmes INTEGER CHECK (emplois_femmes >= 0),
    emplois_crees INTEGER CHECK (emplois_crees >= 0),
    preuve_emploi VARCHAR(20) CHECK (preuve_emploi IN ('DECLARATION', 'DOCUMENT_VU', 'CONSTAT')),
    chiffre_affaires NUMERIC(20,2) CHECK (chiffre_affaires >= 0),
    preuve_ca VARCHAR(20) CHECK (preuve_ca IN ('DECLARATION', 'DOCUMENT_VU', 'CONSTAT')),
    production_locale NUMERIC(20,2) CHECK (production_locale >= 0),
    preuve_production VARCHAR(20) CHECK (preuve_production IN ('DECLARATION', 'DOCUMENT_VU', 'CONSTAT')),
    commentaire VARCHAR(2000),
    transmis_par UUID NOT NULL REFERENCES utilisateurs(id),
    transmis_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (visite_id, revision),
    CONSTRAINT ck_rapport_dates CHECK (periode <= date_visite),
    CONSTRAINT ck_rapport_femmes CHECK (emplois_femmes IS NULL OR (nombre_employes IS NOT NULL AND emplois_femmes <= nombre_employes)),
    -- No figure without its proof, no proof without a figure.
    CONSTRAINT ck_rapport_preuve_emploi CHECK ((COALESCE(nombre_employes, emplois_femmes, emplois_crees) IS NULL) = (preuve_emploi IS NULL)),
    CONSTRAINT ck_rapport_preuve_ca CHECK ((chiffre_affaires IS NULL) = (preuve_ca IS NULL)),
    CONSTRAINT ck_rapport_preuve_production CHECK ((production_locale IS NULL) = (preuve_production IS NULL)),
    CONSTRAINT ck_rapport_non_vide CHECK (COALESCE(preuve_emploi, preuve_ca, preuve_production) IS NOT NULL)
);

CREATE OR REPLACE FUNCTION prevent_field_report_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Field reports are append-only' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_field_report_mutation ON visite_rapports;
CREATE TRIGGER trg_prevent_field_report_mutation BEFORE UPDATE OR DELETE ON visite_rapports
FOR EACH ROW EXECUTE FUNCTION prevent_field_report_mutation();

INSERT INTO permissions (code, description)
VALUES ('visit.own.report', 'Transmettre le rapport des visites de terrain qui lui sont confiées')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;
INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id FROM roles role JOIN permissions permission ON permission.code = 'visit.own.report'
WHERE role.code = 'AGENT_FODIP'
ON CONFLICT DO NOTHING;
