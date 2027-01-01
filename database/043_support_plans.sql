-- P13: training catalogue and support plans after a financing. Additive only.
-- No link to scoring, committee or disbursement tables: following a training decides nothing about money.
CREATE TABLE IF NOT EXISTS formations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titre VARCHAR(150) NOT NULL UNIQUE CHECK (LENGTH(TRIM(titre)) >= 3),
    objectif VARCHAR(500) NOT NULL CHECK (LENGTH(TRIM(objectif)) >= 3),
    duree_heures INTEGER NOT NULL CHECK (duree_heures BETWEEN 1 AND 500),
    format VARCHAR(12) NOT NULL CHECK (format IN ('PRESENTIEL', 'DISTANCE', 'MIXTE')),
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID NOT NULL REFERENCES utilisateurs(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accompagnement_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    financement_id UUID NOT NULL REFERENCES financements(id),
    agent_id UUID NOT NULL REFERENCES utilisateurs(id),
    objectif VARCHAR(500) NOT NULL CHECK (LENGTH(TRIM(objectif)) >= 3),
    statut VARCHAR(10) NOT NULL DEFAULT 'OUVERT' CHECK (statut IN ('OUVERT', 'CLOS')),
    bilan VARCHAR(1000),
    created_by UUID NOT NULL REFERENCES utilisateurs(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    clos_par UUID REFERENCES utilisateurs(id),
    clos_at TIMESTAMPTZ,
    CONSTRAINT ck_plan_separation CHECK (created_by <> agent_id AND (clos_par IS NULL OR clos_par <> agent_id)),
    CONSTRAINT ck_plan_cloture CHECK ((statut = 'CLOS') = (clos_par IS NOT NULL) AND (clos_par IS NULL) = (clos_at IS NULL) AND (statut = 'OUVERT' OR LENGTH(TRIM(COALESCE(bilan, ''))) >= 3))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_plan_ouvert ON accompagnement_plans(financement_id) WHERE statut = 'OUVERT';
CREATE INDEX IF NOT EXISTS idx_plans_agent ON accompagnement_plans(agent_id, statut);

CREATE TABLE IF NOT EXISTS accompagnement_etapes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES accompagnement_plans(id),
    formation_id UUID NOT NULL REFERENCES formations(id),
    date_prevue DATE NOT NULL,
    -- A measurable goal: what is counted, from where, to where.
    indicateur VARCHAR(200) NOT NULL CHECK (LENGTH(TRIM(indicateur)) >= 3),
    valeur_depart NUMERIC(20,2) NOT NULL,
    valeur_cible NUMERIC(20,2) NOT NULL,
    statut VARCHAR(10) NOT NULL DEFAULT 'PREVUE' CHECK (statut IN ('PREVUE', 'SUIVIE', 'ABSENTE')),
    date_seance DATE,
    heures_suivies INTEGER,
    saisie_par UUID REFERENCES utilisateurs(id),
    confirmee_par UUID REFERENCES utilisateurs(id),
    confirmee_at TIMESTAMPTZ,
    valeur_mesuree NUMERIC(20,2),
    date_mesure DATE,
    preuve VARCHAR(20) CHECK (preuve IN ('DECLARATION', 'DOCUMENT_VU', 'CONSTAT')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_etape_cible CHECK (valeur_cible <> valeur_depart),
    CONSTRAINT ck_etape_presence CHECK ((statut = 'PREVUE') = (date_seance IS NULL) AND (date_seance IS NULL) = (saisie_par IS NULL)
        AND (statut = 'SUIVIE') = (heures_suivies IS NOT NULL) AND (heures_suivies IS NULL OR heures_suivies BETWEEN 1 AND 500)),
    CONSTRAINT ck_etape_confirmation CHECK ((confirmee_par IS NULL) = (confirmee_at IS NULL) AND (confirmee_par IS NULL OR (statut = 'SUIVIE' AND confirmee_par <> saisie_par))),
    CONSTRAINT ck_etape_mesure CHECK ((valeur_mesuree IS NULL) = (date_mesure IS NULL) AND (valeur_mesuree IS NULL) = (preuve IS NULL)
        AND (valeur_mesuree IS NULL OR (statut = 'SUIVIE' AND date_mesure >= date_seance)))
);
CREATE INDEX IF NOT EXISTS idx_etapes_plan ON accompagnement_etapes(plan_id, date_prevue);

INSERT INTO permissions (code, description)
VALUES ('support.manage', 'Gérer le catalogue de formations et ouvrir ou clore les plans d’accompagnement'),
       ('support.summary.read', 'Consulter le catalogue de formations et les totaux d’accompagnement'),
       ('support.own.follow', 'Suivre les plans d’accompagnement qui lui sont confiés'),
       ('support.own.read', 'Consulter l’accompagnement de sa propre entreprise et confirmer sa participation')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;
INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id
FROM (VALUES ('DIRECTION_FODIP', 'support.manage'), ('DIRECTION_FODIP', 'support.summary.read'), ('ANALYSTE', 'support.summary.read'), ('AGENT_FODIP', 'support.own.follow'), ('PME', 'support.own.read')) AS mapping(role_code, permission_code)
JOIN roles role ON role.code = mapping.role_code
JOIN permissions permission ON permission.code = mapping.permission_code
ON CONFLICT DO NOTHING;
