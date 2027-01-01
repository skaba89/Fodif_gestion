-- P12: voluntary supplier directory, needs of buyers and non-contractual introductions. Additive only.
-- No price, bank detail or personal data has a column here.
CREATE TABLE IF NOT EXISTS annuaire_publications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type VARCHAR(10) NOT NULL CHECK (type IN ('FICHE', 'BESOIN')),
    entreprise_id UUID NOT NULL REFERENCES entreprises(id),
    titre VARCHAR(150) NOT NULL CHECK (LENGTH(TRIM(titre)) >= 3),
    description VARCHAR(1500) NOT NULL CHECK (LENGTH(TRIM(description)) >= 10),
    maillon VARCHAR(20) NOT NULL CHECK (maillon IN ('APPROVISIONNEMENT', 'PRODUCTION', 'TRANSFORMATION', 'LOGISTIQUE', 'DISTRIBUTION', 'SERVICES')),
    -- Professional address, shown only to a company whose introduction was accepted.
    contact_email VARCHAR(255) NOT NULL,
    date_limite DATE,
    statut VARCHAR(10) NOT NULL DEFAULT 'SOUMISE' CHECK (statut IN ('SOUMISE', 'PUBLIEE', 'REFUSEE', 'RETIREE')),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    accord_version VARCHAR(20) NOT NULL,
    accord_par UUID NOT NULL REFERENCES utilisateurs(id),
    accord_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decide_par UUID REFERENCES utilisateurs(id),
    decide_at TIMESTAMPTZ,
    motif VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_annuaire_date CHECK ((type = 'BESOIN') = (date_limite IS NOT NULL)),
    CONSTRAINT ck_annuaire_decision CHECK ((decide_par IS NULL) = (decide_at IS NULL) AND (statut NOT IN ('PUBLIEE', 'REFUSEE') OR decide_par IS NOT NULL)),
    CONSTRAINT ck_annuaire_separation CHECK (decide_par IS NULL OR decide_par <> accord_par),
    CONSTRAINT ck_annuaire_motif CHECK (statut <> 'REFUSEE' OR LENGTH(TRIM(COALESCE(motif, ''))) >= 3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_annuaire_fiche ON annuaire_publications(entreprise_id) WHERE type = 'FICHE';
CREATE INDEX IF NOT EXISTS idx_annuaire_statut ON annuaire_publications(statut, type);
CREATE INDEX IF NOT EXISTS idx_annuaire_entreprise ON annuaire_publications(entreprise_id);

CREATE TABLE IF NOT EXISTS annuaire_relations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    besoin_id UUID NOT NULL REFERENCES annuaire_publications(id),
    fiche_id UUID NOT NULL REFERENCES annuaire_publications(id),
    statut VARCHAR(10) NOT NULL DEFAULT 'PROPOSEE' CHECK (statut IN ('PROPOSEE', 'ACCEPTEE', 'DECLINEE')),
    propose_par UUID NOT NULL REFERENCES utilisateurs(id),
    propose_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decide_par UUID REFERENCES utilisateurs(id),
    decide_at TIMESTAMPTZ,
    UNIQUE (besoin_id, fiche_id),
    CONSTRAINT ck_relation_decision CHECK ((statut = 'PROPOSEE') = (decide_par IS NULL) AND (decide_par IS NULL) = (decide_at IS NULL)),
    CONSTRAINT ck_relation_separation CHECK (decide_par IS NULL OR decide_par <> propose_par)
);
CREATE INDEX IF NOT EXISTS idx_annuaire_relations_fiche ON annuaire_relations(fiche_id);

INSERT INTO permissions (code, description)
VALUES ('directory.own.manage', 'Consulter l’annuaire et gérer les publications de sa propre entreprise'),
       ('directory.review', 'Contrôler les publications avant leur mise en ligne dans l’annuaire')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;
INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id
FROM (VALUES ('PME', 'directory.own.manage'), ('AGENT_FODIP', 'directory.review')) AS mapping(role_code, permission_code)
JOIN roles role ON role.code = mapping.role_code
JOIN permissions permission ON permission.code = mapping.permission_code
ON CONFLICT DO NOTHING;
